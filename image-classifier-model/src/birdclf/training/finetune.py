"""End-to-end fine-tuning of the backbone and head on stored bird crops (`train --mode finetune`).

Training crops are re-cropped and degraded on the fly (`augment.FieldAugment`); validation uses
the deterministic crop that prediction uses.

- **LP-FT:** the head starts from a linear probe fitted on the frozen backbone (fitted first if
  missing), so early updates don't wreck the pretrained features with a random head's gradients.
- **EMA:** a running average of the weights is validated beside the raw weights after every
  epoch; whichever scores higher can become the best checkpoint (`paths.BIRD_MODEL`).
- **Stop and resume anywhere:** the training state is saved every `checkpoint_minutes` and when
  the process is asked to stop (Ctrl-C or SIGTERM: it finishes the current step and saves).
  Each epoch's photo order is fixed by (seed, epoch), so a resumed run continues with exactly
  the photos that epoch hadn't seen yet. A second Ctrl-C stops at once, without saving.
"""

import csv
import math
import re
import signal
import threading
import time
from pathlib import Path

import torch
import torch.nn.functional as F
from torch.utils.data import DataLoader, Sampler

from birdclf import paths
from birdclf.classifier import LinearHead
from birdclf.features import amp_dtype, get_device
from birdclf.model import BirdModel
from birdclf.training.augment import FieldAugment, random_erasing
from birdclf.training.evaluate import topk_accuracy
from birdclf.training.train import CropDataset, probe_path

BLOCK_RE = re.compile(r"(?:^|\.)(?:blocks|layers?|resblocks)\.(\d+)\.")
EMBEDDING_PARTS = {
    "patch_embed",
    "cls_token",
    "pos_embed",
    "reg_token",
    "embeddings",
    "conv1",
    "class_embedding",
    "positional_embedding",
    "ln_pre",
    "rope",
}
LOG_FIELDS = [
    "epoch",
    "step",
    "train_loss",
    "val_loss",
    "val_top1",
    "val_top5",
    "ema_top1",
    "lr",
    "seconds",
]
# Settings that fix which photos a micro-batch holds; a mid-epoch resume needs them unchanged.
PLAN_KEYS = ("batch", "accum", "seed", "n_train")


def last_path() -> Path:
    """Resumable training state, beside the best checkpoint."""
    return paths.TRAINING_MODELS / "bird_model_last.pt"


def log_path() -> Path:
    return paths.TRAINING_OUTPUTS / "finetune_log.csv"


def block_index(param_name: str) -> int | None:
    """Transformer block number a parameter belongs to, or None (embeddings, final norm...)."""
    m = BLOCK_RE.search(param_name)
    return int(m.group(1)) if m else None


def is_embedding(param_name: str) -> bool:
    return param_name.removeprefix("hf.").split(".")[0] in EMBEDDING_PARTS


def freeze_first_blocks(backbone: torch.nn.Module, n: int) -> None:
    """Freeze the embeddings and the first `n` transformer blocks (saves GPU memory)."""
    if n <= 0:
        return
    for name, p in backbone.named_parameters():
        idx = block_index(name)
        if (idx is not None and idx < n) or (idx is None and is_embedding(name)):
            p.requires_grad = False


def backbone_groups(backbone: torch.nn.Module, lr: float, weight_decay: float, decay: float):
    """AdamW parameter groups with layer-wise learning-rate decay (deeper layers learn faster)."""
    if hasattr(backbone, "group_matcher"):  # timm model: it knows its own layer structure
        from timm.optim import param_groups_layer_decay

        groups = param_groups_layer_decay(backbone, weight_decay, layer_decay=decay)
        for g in groups:
            g["lr"] = lr * g.pop("lr_scale")
        return groups

    named = list(backbone.named_parameters())
    depth = 1 + max((i for n, _ in named if (i := block_index(n)) is not None), default=0)
    groups: dict[tuple[int, bool], dict] = {}
    for name, p in named:
        if not p.requires_grad:
            continue
        idx = block_index(name)
        layer = idx + 1 if idx is not None else (0 if is_embedding(name) else depth + 1)
        no_decay = p.ndim <= 1
        group = groups.setdefault(
            (layer, no_decay),
            {
                "params": [],
                "lr": lr * decay ** (depth + 1 - layer),
                "weight_decay": 0.0 if no_decay else weight_decay,
            },
        )
        group["params"].append(p)
    return list(groups.values())


def build_optimizer(model: BirdModel, ft: dict) -> torch.optim.Optimizer:
    groups = backbone_groups(
        model.backbone, ft["lr_backbone"], ft["weight_decay"], ft["layer_decay"]
    )
    groups.append(
        {"params": list(model.head.parameters()), "lr": ft["lr_head"], "weight_decay": 0.0}
    )
    return torch.optim.AdamW(groups)


def warmup_cosine(warmup_steps: int, total_steps: int):
    """LR multiplier per optimizer step: linear warmup, then cosine decay to zero."""

    def factor(step: int) -> float:
        if step < warmup_steps:
            return (step + 1) / max(1, warmup_steps)
        progress = (step - warmup_steps) / max(1, total_steps - warmup_steps)
        return 0.5 * (1 + math.cos(math.pi * min(1.0, progress)))

    return factor


def warm_start_head(model: BirdModel) -> bool:
    """Initialise the head from a linear probe that matches this model's backbone and classes.

    Looks for the backbone's own probe first, then v0.2's `paths.CLASSIFIER`. The probe
    standardizes features first; fold that into the weights:
    ((f - m) / s) @ W.T + b  ==  f @ (W / s).T + (b - W @ (m / s)).
    """
    for path in (probe_path(model.backbone_name), paths.CLASSIFIER):
        if not path.exists():
            continue
        probe = LinearHead.load(path)
        if probe.backbone != model.backbone_name or probe.classes != model.classes:
            continue
        if probe.weight.shape != model.head.weight.shape:
            continue
        with torch.no_grad():
            model.head.weight.copy_(probe.weight / probe.std)
            model.head.bias.copy_(probe.bias - (probe.weight * (probe.mean / probe.std)).sum(1))
        return True
    return False


class EpochSampler(Sampler):
    """Random order like `shuffle=True`, but fixed by (seed, epoch) and able to start part-way.

    A run resumed in the middle of an epoch therefore sees exactly the photos that epoch hadn't
    reached yet, in the same order the uninterrupted run would have.
    """

    def __init__(self, n: int, seed: int = 0):
        self.n, self.seed, self.epoch, self.start = n, seed, 0, 0

    def set_epoch(self, epoch: int, start: int = 0) -> None:
        self.epoch, self.start = epoch, start

    def order(self) -> torch.Tensor:
        g = torch.Generator().manual_seed(self.seed * 1_000_003 + self.epoch)
        return torch.randperm(self.n, generator=g)

    def __iter__(self):
        return iter(self.order()[self.start :].tolist())

    def __len__(self) -> int:
        return max(0, self.n - self.start)


class Ema:
    """Exponential moving average of the trainable weights.

    The decay warms up as (1 + t) / (10 + t), capped at `decay`, so early on the average
    follows the weights closely instead of being anchored to the starting point.
    """

    def __init__(self, model: torch.nn.Module, decay: float):
        self.decay, self.updates = decay, 0
        self.names = [n for n, p in model.named_parameters() if p.requires_grad]
        params = dict(model.named_parameters())
        self.shadow = [params[n].detach().clone() for n in self.names]

    def _live(self, model) -> list[torch.Tensor]:
        params = dict(model.named_parameters())
        return [params[n] for n in self.names]

    @torch.no_grad()
    def update(self, model) -> None:
        self.updates += 1
        d = min(self.decay, (1 + self.updates) / (10 + self.updates))
        torch._foreach_lerp_(self.shadow, [p.detach() for p in self._live(model)], 1 - d)

    @torch.no_grad()
    def swap(self, model) -> None:
        """Exchange the model's weights with the average (call again to swap back). No copies."""
        for i, p in enumerate(self._live(model)):
            p.data, self.shadow[i] = self.shadow[i], p.data

    def state_dict(self) -> dict:
        return {"updates": self.updates, "names": self.names, "shadow": self.shadow}

    def load_state_dict(self, state: dict) -> None:
        if state["names"] != self.names:
            raise ValueError("EMA state belongs to a different set of trainable parameters")
        self.updates = state["updates"]
        for mine, saved in zip(self.shadow, state["shadow"], strict=True):
            mine.copy_(saved)


class StopRequest:
    """While active, Ctrl-C / SIGTERM only ask training to stop after the current step.

    A second request raises KeyboardInterrupt at once (no save).
    """

    SIGNALS = (signal.SIGINT, signal.SIGTERM)

    def __init__(self):
        self.requested, self._old = False, {}

    def _ask(self, signum, frame):
        if self.requested:
            raise KeyboardInterrupt
        self.requested = True
        print("\nstop requested: finishing this step, then saving (again to quit now)", flush=True)

    def __enter__(self):
        if threading.current_thread() is threading.main_thread():
            self._old = {s: signal.signal(s, self._ask) for s in self.SIGNALS}
        return self

    def __exit__(self, *exc):
        for s, handler in self._old.items():
            signal.signal(s, handler)


def _ignore_stop_signals(worker_id: int) -> None:
    """DataLoader workers leave Ctrl-C / SIGTERM to the main process, which stops cleanly.

    (`pkill -f` and Ctrl-C reach the workers too; if they died, the main process couldn't
    finish its step and save.) Workers still exit when the main process does.
    """
    for s in StopRequest.SIGNALS:
        signal.signal(s, signal.SIG_IGN)


def shutdown_workers(*loaders: DataLoader) -> None:
    """Stop persistent DataLoader workers now.

    They ignore SIGTERM (see `_ignore_stop_signals`), so multiprocessing's exit-time
    `terminate()` can't stop them, and the process would hang on exit waiting for them.
    """
    for loader in loaders:
        it = getattr(loader, "_iterator", None)
        if it is not None and hasattr(it, "_shutdown_workers"):
            it._shutdown_workers()
        loader._iterator = None


def make_loaders(model: BirdModel, train_rows, val_rows, cfg: dict, sampler: Sampler):
    ft, pad = cfg["finetune"], cfg["detection"]["crop"]["pad"]
    base = model.transform()
    from torchvision import transforms as T

    train_tf = T.Compose([base, random_erasing(cfg["augment"])])
    train = CropDataset(
        train_rows,
        train_tf,
        model.img_size,
        pad,
        model.classes,
        augment=FieldAugment(cfg["augment"], model.img_size),
    )
    val = CropDataset(val_rows, base, model.img_size, pad, model.classes)
    workers, cuda = ft["workers"], torch.cuda.is_available()
    common = {
        "num_workers": workers,
        "pin_memory": cuda,
        "persistent_workers": workers > 0,
        "worker_init_fn": _ignore_stop_signals if workers > 0 else None,
    }
    if workers > 0:
        common["prefetch_factor"] = ft.get("prefetch", 4)
    return (
        DataLoader(train, batch_size=ft["batch"], sampler=sampler, **common),
        DataLoader(val, batch_size=ft["batch"] * 2, **common),
    )


@torch.no_grad()
def validate(model: BirdModel, loader, device: str, use_amp: bool) -> dict:
    model.eval()
    all_logits, all_y = [], []
    for x, y in loader:
        with torch.autocast(device, dtype=amp_dtype(), enabled=use_amp):
            all_logits.append(model.logits(x.to(device)).float().cpu())
        all_y.append(y)
    model.train()
    logits, y = torch.cat(all_logits), torch.cat(all_y)
    acc = topk_accuracy(logits.numpy(), y.numpy())
    return {
        "val_loss": F.cross_entropy(logits, y).item(),
        "val_top1": acc["top1"],
        "val_top5": acc["top5"],
    }


def append_log(row: dict) -> None:
    path = log_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    new = not path.exists()
    with path.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=LOG_FIELDS)
        if new:
            w.writeheader()
        w.writerow(row)


def save_last(model, opt, sched, scaler, ema, progress: dict) -> None:
    """Write the full training state atomically (a crash mid-write keeps the previous file)."""
    state = {
        "model": {k: v.detach().cpu() for k, v in model.state_dict().items()},
        "optimizer": opt.state_dict(),
        "scheduler": sched.state_dict(),
        "scaler": scaler.state_dict(),
        "ema": ema.state_dict() if ema is not None else None,
        "classes": model.classes,
        "backbone_name": model.backbone_name,
        **progress,
    }
    path = last_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    torch.save(state, tmp)
    tmp.replace(path)


def _hms(seconds: float) -> str:
    seconds = max(0, int(seconds))
    return f"{seconds // 3600}h{seconds % 3600 // 60:02d}m"


def _ensure_probe(cfg: dict, model_name: str) -> None:
    """Fit the backbone's linear probe (from cached features) if it doesn't exist yet."""
    if probe_path(model_name).exists():
        return
    from birdclf.training.train import fit_probe

    print(f"no linear probe for {model_name} yet: fitting one to start the head from")
    fit_probe(cfg, model_name)


def run(cfg: dict, epochs: int | None = None, max_steps: int | None = None) -> None:
    """Fine-tune on the train crops. `max_steps` (optimizer steps) is for quick smoke tests."""
    from birdclf.runs import Stopped
    from birdclf.training import prepare

    ft = cfg["finetune"]
    train_rows, val_rows = prepare.load_crop_rows("train"), prepare.load_crop_rows("val")
    if not train_rows or not val_rows:
        raise SystemExit(f"Need train and val crops in {paths.CROPS_TSV} -- run `birdclf prepare`.")
    classes = sorted({r["species"] for r in train_rows})
    known = set(classes)
    val_rows = [r for r in val_rows if r["species"] in known]

    name = cfg["model"]["backbone"]
    if ft.get("probe_init", True):
        _ensure_probe(cfg, name)
    torch.manual_seed(ft.get("seed", 0))
    device = get_device()
    use_amp = device == "cuda"
    model = BirdModel.create(name, classes, pretrained=True)
    if warm_start_head(model):
        print("head initialised from the linear probe")
    elif ft.get("probe_init", True):
        raise SystemExit(f"{probe_path(name)} doesn't match this backbone and classes.")
    freeze_first_blocks(model.backbone, ft["freeze_blocks"])
    if ft["grad_checkpointing"]:
        model.set_grad_checkpointing(True)
    model.to(device)

    seed, batch, accum = ft.get("seed", 0), ft["batch"], ft["accum"]
    sampler = EpochSampler(len(train_rows), seed)
    train_loader, val_loader = make_loaders(model, train_rows, val_rows, cfg, sampler)
    epochs = epochs or ft["epochs"]
    micro_per_epoch = math.ceil(len(train_rows) / batch)
    steps_per_epoch = math.ceil(micro_per_epoch / accum)
    total_steps = epochs * steps_per_epoch
    opt = build_optimizer(model, ft)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, warmup_cosine(round(ft["warmup_epochs"] * steps_per_epoch), total_steps)
    )
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp and amp_dtype() == torch.float16)
    ema = Ema(model, ft["ema_decay"]) if ft.get("ema_decay", 0) > 0 else None
    plan = {"batch": batch, "accum": accum, "seed": seed, "n_train": len(train_rows)}

    start_epoch, micro0, best, step = 0, 0, -1.0, 0
    loss_sum, seen = 0.0, 0
    if last_path().exists():
        state = torch.load(last_path(), map_location="cpu", weights_only=False)
        same_model = state["classes"] == model.classes and state["backbone_name"] == name
        saved_plan = state.get("plan", {})
        if not same_model:
            raise SystemExit(
                f"{last_path()} was saved for a different backbone or species list. "
                "Move it out of models/ to start a new fine-tune."
            )
        if state.get("micro", 0) and any(saved_plan.get(k) != plan[k] for k in PLAN_KEYS):
            raise SystemExit(
                f"{last_path()} stopped mid-epoch with batch/accum/seed/photos {saved_plan}; "
                f"the config now gives {plan}. Restore those settings to resume."
            )
        model.load_state_dict(state["model"])
        opt.load_state_dict(state["optimizer"])
        sched.load_state_dict(state["scheduler"])
        if state.get("scaler"):
            scaler.load_state_dict(state["scaler"])
        if ema is not None and state.get("ema"):
            ema.load_state_dict(state["ema"])
        start_epoch, micro0 = state["epoch"], state.get("micro", 0)
        best, step = state["best_top1"], state.get("step", start_epoch * steps_per_epoch)
        loss_sum, seen = state.get("loss_sum", 0.0), state.get("seen", 0)
        where = f"photo {micro0 * batch:,} of epoch" if micro0 else "the start of epoch"
        so_far = f"best val top-1 {best:.3f}" if best >= 0 else "no epoch finished yet"
        print(f"resuming at {where} {start_epoch + 1}/{epochs} ({so_far})")
        del state
    if start_epoch >= epochs:
        print(f"already trained for {start_epoch} epochs; move {last_path()} away to start over")
        return

    n_train = sum(p.numel() for p in model.parameters() if p.requires_grad)
    print(f"device: {device}  classes: {len(classes)}  trainable params: {n_train / 1e6:.1f}M")
    print(f"train crops: {len(train_rows)}  val crops: {len(val_rows)}")
    print(
        f"{epochs} epochs x {steps_per_epoch} steps (batch {batch} x accum {accum}); "
        f"EMA {'off' if ema is None else ft['ema_decay']}; "
        f"saving every {ft['checkpoint_minutes']} min"
    )

    def progress(epoch_done: int, micro_done: int) -> dict:
        return {
            "epoch": epoch_done,
            "micro": micro_done,
            "step": step,
            "best_top1": best,
            "loss_sum": loss_sum,
            "seen": seen,
            "plan": plan,
        }

    every = ft["checkpoint_minutes"] * 60
    last_save, run_start, run_step0 = time.time(), time.time(), step
    try:
        with StopRequest() as stop:
            for epoch in range(start_epoch, epochs):
                sampler.set_epoch(epoch, start=micro0 * batch)
                model.train()
                epoch_start = time.time()
                opt.zero_grad(set_to_none=True)
                for j, (x, y) in enumerate(train_loader):
                    i = micro0 + j  # micro-batch index within the epoch
                    x, y = x.to(device, non_blocking=True), y.to(device, non_blocking=True)
                    with torch.autocast(device, dtype=amp_dtype(), enabled=use_amp):
                        logits = model.logits(x)
                    loss = F.cross_entropy(logits.float(), y, label_smoothing=ft["label_smoothing"])
                    scaler.scale(loss / accum).backward()
                    loss_sum, seen = loss_sum + loss.item() * len(y), seen + len(y)
                    if (i + 1) % accum and i + 1 != micro_per_epoch:
                        continue
                    scaler.unscale_(opt)
                    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                    scaler.step(opt)
                    scaler.update()
                    opt.zero_grad(set_to_none=True)
                    sched.step()
                    if ema is not None:
                        ema.update(model)
                    step += 1
                    if step % 50 == 0:
                        rate = (step - run_step0) / max(1e-9, time.time() - run_start)
                        photos_s = rate * batch * accum
                        print(
                            f"  step {step}/{total_steps} ({100 * step / total_steps:.1f}%)  "
                            f"loss {loss_sum / max(1, seen):.4f}  {photos_s:.0f} photos/s  "
                            f"epoch left {_hms((steps_per_epoch * (epoch + 1) - step) / rate)}  "
                            f"all left {_hms((total_steps - step) / rate)}",
                            flush=True,
                        )
                    if stop.requested:
                        save_last(model, opt, sched, scaler, ema, progress(epoch, i + 1))
                        print(f"saved {last_path()}; run the same command to resume")
                        raise Stopped("stop requested")
                    if time.time() - last_save >= every:
                        save_last(model, opt, sched, scaler, ema, progress(epoch, i + 1))
                        last_save = time.time()
                    if max_steps is not None and step >= max_steps:
                        break

                micro0 = 0
                metrics = validate(model, val_loader, device, use_amp)
                ema_top1 = None
                if ema is not None:
                    ema.swap(model)
                    ema_metrics = validate(model, val_loader, device, use_amp)
                    ema_top1 = ema_metrics["val_top1"]
                    if ema_top1 > max(best, metrics["val_top1"]):
                        best = ema_top1
                        model.save(paths.BIRD_MODEL)
                        print(f"  saved {paths.BIRD_MODEL} (EMA weights, top-1 {ema_top1:.3f})")
                    ema.swap(model)
                if metrics["val_top1"] > best:
                    best = metrics["val_top1"]
                    model.save(paths.BIRD_MODEL)
                    print(f"  saved {paths.BIRD_MODEL} (top-1 {best:.3f})")
                train_loss = loss_sum / max(1, seen)
                print(
                    f"epoch {epoch + 1}/{epochs}: train loss {train_loss:.4f}  "
                    f"val loss {metrics['val_loss']:.4f}  top-1 {metrics['val_top1']:.3f}  "
                    f"top-5 {metrics['val_top5']:.3f}"
                    + ("" if ema_top1 is None else f"  EMA top-1 {ema_top1:.3f}"),
                    flush=True,
                )
                loss_sum, seen = 0.0, 0
                save_last(model, opt, sched, scaler, ema, progress(epoch + 1, 0))
                last_save = time.time()
                append_log(
                    {
                        "epoch": epoch + 1,
                        "step": step,
                        "train_loss": round(train_loss, 5),
                        "val_loss": round(metrics["val_loss"], 5),
                        "val_top1": round(metrics["val_top1"], 5),
                        "val_top5": round(metrics["val_top5"], 5),
                        "ema_top1": "" if ema_top1 is None else round(ema_top1, 5),
                        "lr": opt.param_groups[-1]["lr"],
                        "seconds": round(time.time() - epoch_start, 1),
                    }
                )
                if stop.requested:
                    print(f"saved {last_path()}; run the same command to resume")
                    raise Stopped("stop requested")
                if max_steps is not None and step >= max_steps:
                    break
    finally:
        shutdown_workers(train_loader, val_loader)
    print(f"done. best val top-1 {best:.3f}")
