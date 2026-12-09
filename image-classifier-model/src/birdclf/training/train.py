"""Train the species classifier: a linear probe on frozen features, or full fine-tuning.

The probe path embeds the stored bird crops with one backbone (cached per backbone) and fits a
linear head on them. `--mode finetune` hands over to `finetune.py`.
"""

import json
import shutil
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from torch.utils.data import DataLoader, Dataset

from birdclf import paths
from birdclf.classifier import LinearHead
from birdclf.features import Backbone, backbone_key
from birdclf.training.augment import eval_crop


class CropDataset(Dataset):
    """Stored context crops -> (tensor, label). Eval crops by default, `augment` for training."""

    def __init__(self, rows, transform, out_size, pad, classes=None, augment=None):
        self.rows, self.transform, self.out_size, self.pad = rows, transform, out_size, pad
        self.index = {c: i for i, c in enumerate(classes)} if classes else {}
        self.augment = augment

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        row = self.rows[i]
        try:
            img = Image.open(paths.CROPS / row["file"]).convert("RGB")
        except OSError:  # unreadable file: reuse the next sample rather than kill the run
            return self[(i + 1) % len(self)]
        box, found = (row["x1"], row["y1"], row["x2"], row["y2"]), bool(row["found"])
        if self.augment is not None:
            img = self.augment(img, box, found)
        else:
            img = eval_crop(img, box, found, self.pad, self.out_size)
        return self.transform(img), self.index.get(row["species"], -1)


def embed_crops(backbone: Backbone, split: str, cfg: dict):
    """Return (X, y) for a split: eval crops embedded with `backbone`, cached on disk."""
    from birdclf.training import prepare

    folder = paths.EMBEDDINGS_ROOT / backbone.key
    fx, fy, meta = folder / f"{split}_X.npy", folder / f"{split}_y.npy", folder / f"{split}.json"
    if fx.exists() and fy.exists():
        print(f"{split}: loading cached embeddings")
        return np.load(fx), np.load(fy)

    rows = prepare.load_crop_rows(split)
    if not rows:
        raise SystemExit(f"No '{split}' crops in {paths.CROPS_TSV} -- run `birdclf prepare` first.")
    print(f"{split}: embedding {len(rows)} crops with {backbone.name}")

    species = sorted({r["species"] for r in rows})
    pad = cfg["detection"]["crop"]["pad"]
    data = CropDataset(rows, backbone.transform, backbone.img_size, pad, classes=species)
    t = cfg["train"]
    loader = DataLoader(data, batch_size=t["batch"], num_workers=t["workers"])
    feats, labels, model_seconds = [], [], 0.0
    for n, (x, label) in enumerate(loader):
        labels.append(label)  # from the dataset, so a substituted unreadable crop stays paired
        start = time.perf_counter()
        feats.append(backbone.embed_pixels(x, amp=True).cpu())
        if backbone.device == "cuda":
            torch.cuda.synchronize()
        model_seconds += time.perf_counter() - start
        if n % 20 == 0:
            print(f"  {n * t['batch']}/{len(rows)}")

    X = torch.cat(feats).numpy()
    y = np.array(species)[torch.cat(labels).numpy()]
    folder.mkdir(parents=True, exist_ok=True)
    np.save(fx, X)
    np.save(fy, y)
    info = {"images": len(rows), "model_seconds": model_seconds}
    info["photos"] = [r["photo"] for r in rows]  # row order of X, for alignment on cache reloads
    meta.write_text(json.dumps(info))
    return X, y


def cached_photos(backbone_key: str, split: str, y) -> list[str] | None:
    """Photo stems aligned with the cached rows of `embed_crops` (None if that can't be proven).

    New caches store the stems in the sidecar json. Older ones don't, so crops.tsv is re-read and
    accepted only if its row count and species sequence match the cached labels `y` exactly.
    """
    from birdclf.training import prepare

    meta = paths.EMBEDDINGS_ROOT / backbone_key / f"{split}.json"
    if meta.exists():
        photos = json.loads(meta.read_text()).get("photos")
        if photos is not None:
            return photos if len(photos) == len(y) else None
    rows = prepare.load_crop_rows(split)
    if len(rows) == len(y) and all(r["species"] == str(c) for r, c in zip(rows, y, strict=True)):
        return [r["photo"] for r in rows]
    return None


def fit_head(Xtr, ytr, device, epochs, lr, weight_decay, label_smoothing, batch=512):
    """Fit a standardized linear softmax head with AdamW + cosine schedule."""
    classes = sorted({str(c) for c in ytr})
    idx = {c: i for i, c in enumerate(classes)}
    mean, std = Xtr.mean(0), Xtr.std(0) + 1e-6
    X = torch.tensor((Xtr - mean) / std, dtype=torch.float32, device=device)
    y = torch.tensor([idx[str(c)] for c in ytr], device=device)

    linear = nn.Linear(X.shape[1], len(classes)).to(device)
    opt = torch.optim.AdamW(linear.parameters(), lr=lr, weight_decay=weight_decay)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=label_smoothing)

    for epoch in range(epochs):
        linear.train()
        perm = torch.randperm(len(X), device=device)
        total = 0.0
        for i in range(0, len(perm), batch):
            b = perm[i : i + batch]
            loss = loss_fn(linear(X[b]), y[b])
            opt.zero_grad()
            loss.backward()
            opt.step()
            total += loss.item() * len(b)
        sched.step()
        if (epoch + 1) % 10 == 0:
            print(f"epoch {epoch + 1}/{epochs}: train loss {total / len(X):.4f}")

    return LinearHead(
        weight=linear.weight.detach(),
        bias=linear.bias.detach(),
        mean=torch.tensor(mean, dtype=torch.float32, device=device),
        std=torch.tensor(std, dtype=torch.float32, device=device),
        classes=classes,
    )


def known_mask(head: LinearHead, labels) -> np.ndarray:
    """Boolean mask of the rows whose species the head knows."""
    known = set(head.classes)
    return np.array([str(c) in known for c in labels])


def val_scores(head: LinearHead, X, labels) -> tuple[np.ndarray, np.ndarray]:
    """(logits, int labels) for the val rows whose species the head knows."""
    idx = {c: i for i, c in enumerate(head.classes)}
    keep = known_mask(head, labels)
    y = np.array([idx[str(c)] for c in labels[keep]])
    with torch.no_grad():
        scores = head.logits(torch.tensor(X[keep], dtype=torch.float32, device=head.mean.device))
    return scores.cpu().numpy(), y


def probe_path(backbone_name: str) -> Path:
    """Where the linear probe for `backbone_name` is saved, beside the fine-tuned model.

    v0.2's DINOv2 probe stays in `paths.CLASSIFIER`; probes trained since then get their own file,
    so training a probe never overwrites another model.
    """
    return paths.TRAINING_MODELS / f"probe_{backbone_key(backbone_name)}.pt"


def fit_probe(cfg: dict, name: str | None = None, epochs: int | None = None, reembed=False):
    """Embed the crops with backbone `name` (cached), fit a linear head and save it."""
    t = cfg["train"]
    backbone = Backbone(name or cfg["model"]["backbone"])
    print("device:", backbone.device)
    cache = paths.EMBEDDINGS_ROOT / backbone.key
    if reembed and cache.exists():
        shutil.rmtree(cache)

    Xtr, ytr = embed_crops(backbone, "train", cfg)
    Xva, yva = embed_crops(backbone, "val", cfg)
    head = fit_head(
        Xtr,
        ytr,
        backbone.device,
        epochs or t["epochs"],
        t["lr"],
        t["weight_decay"],
        t["label_smoothing"],
    )
    head.backbone = backbone.name
    out = probe_path(backbone.name)
    head.save(out)
    print("saved", out)

    from birdclf.training.evaluate import topk_accuracy

    scores, y = val_scores(head, Xva, yva)
    acc = topk_accuracy(scores, y)
    print(f"val top-1 {acc['top1']:.3f}   top-5 {acc['top5']:.3f}   ({len(y)} crops)")
    del backbone
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return head


def run(cfg: dict, reembed: bool = False, epochs: int | None = None, mode: str = "probe") -> None:
    if mode == "finetune":
        from birdclf.training import finetune

        finetune.run(cfg, epochs=epochs)
        return
    if mode != "probe":
        raise SystemExit(f"Unknown mode {mode!r}; use 'probe' or 'finetune'.")
    fit_probe(cfg, epochs=epochs, reembed=reembed)
