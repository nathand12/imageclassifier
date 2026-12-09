"""WiSE-FT (`birdclf wise`): blend the fine-tuned weights with the pretrained ones.

    blend(α) = α · fine-tuned + (1 − α) · pretrained      (every weight, backbone and head)

The pretrained side is BioCLIP 2's own image tower with the linear-probe head the fine-tune
started from, so α = 0 is the probe and α = 1 the fine-tuned model. A blend often keeps most of
the fine-tuned accuracy and wins back some of the pretrained model's robustness on photos unlike
the training set (Wortsman et al., 2022).

**Choosing α honestly.** Field-test photos are split by position: α is picked on the even half
and the result is reported on the odd half, which plays no part in the choice. The score is
field_test top-1 plus field_hard accuracy on the 80% most confident (the acceptance metrics).

**Fast.** The detector runs once: each field-test photo's classifier crops are cached as raw
pixels (`data/processed/wise_cache`), so a blend only re-classifies the crops (a few minutes)
instead of re-reading and re-detecting 16k full-size photos. Scoring the cache gives the same
numbers as `Predictor.predict_proba`: same crops, same flips, same normalization, fp32.

Stop any time (Ctrl-C / `pkill`); the next run continues the cache and skips finished blends.
"""

import hashlib
import json
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from torch.utils.data import DataLoader, Dataset

from birdclf import paths
from birdclf.imaging import load_image
from birdclf.training import evaluate

CACHE = paths.WISE_CACHE
SWEEP_JSON = paths.TRAINING_OUTPUTS / "wise_sweep.json"
KEYS = ("num_images", "top1", "top5", "acc@50", "acc@80", "acc@90", "coverage_at_97")


def blend_state(ft: dict, zs: dict, alpha: float) -> dict:
    """α · ft + (1 − α) · zs for every float tensor (exact copies at α = 0 and 1)."""
    if alpha >= 1:
        return ft
    if alpha <= 0:
        return zs
    return {
        k: torch.lerp(zs[k], v, alpha) if torch.is_floating_point(v) else v for k, v in ft.items()
    }


def pretrained_model(name: str, classes: list[str]):
    """BioCLIP 2's pretrained tower with the linear-probe head folded in (the α = 0 end)."""
    from birdclf.model import BirdModel
    from birdclf.training.finetune import warm_start_head
    from birdclf.training.train import probe_path

    model = BirdModel.create(name, classes, pretrained=True)
    if not warm_start_head(model):
        raise SystemExit(f"{probe_path(name)} is missing or doesn't match the fine-tuned classes.")
    return model


def objective(tune: dict) -> float:
    return tune["field_test"]["top1"] + tune["field_hard"]["acc@80"]


def choose(results: dict[float, dict]) -> float:
    """Best α on the tune half; ties go to the larger α (closer to the fine-tuned model)."""
    return max(results, key=lambda a: (round(objective(results[a]["tune"]), 6), a))


# --------------------------------------------------------------------------- crop cache


class _Photos(Dataset):
    """Full-size field-test photos, loaded in worker processes (the slow part is the disk)."""

    def __init__(self, files: list[Path], todo: list[int]):
        self.files, self.todo = files, todo

    def __len__(self):
        return len(self.todo)

    def __getitem__(self, k):
        i = self.todo[k]
        try:
            return i, np.asarray(load_image(self.files[i]))
        except Exception as e:  # evaluate skips unreadable photos too
            print("skip", self.files[i], e)
            return i, None


def _first(batch):
    return batch[0]


def _items(classes: list[str]):
    """(files, labels, hard mask) for the field-test photos whose species the model knows."""
    idx = {c: i for i, c in enumerate(classes)}
    items = [(p, s) for p, s, _ in evaluate.field_items("field_test") if s in idx]
    hard = set()
    if paths.FIELD_HARD.exists():
        hard = {r for r in paths.FIELD_HARD.read_text(encoding="utf-8").split() if r}
    files = [p for p, _ in items]
    labels = np.array([idx[s] for _, s in items], dtype=int)
    is_hard = np.array([p.relative_to(paths.FIELD_TEST).as_posix() in hard for p in files])
    return files, labels, is_hard


def _signature(files: list[Path], cfg: dict, img_size: int) -> str:
    """Identifies what the cache holds; a change in photos or crop settings rebuilds it."""
    key = json.dumps(
        {
            "files": [Path(p).relative_to(paths.FIELD_TEST).as_posix() for p in files],
            "crop": cfg["detection"]["crop"],
            "tta": cfg["predict"]["tta"],
            "pads": cfg["predict"]["tta_pads"],
            "use_crop": cfg["predict"]["use_crop"],
            "size": img_size,
        },
        sort_keys=True,
        default=str,
    )
    return hashlib.sha1(key.encode()).hexdigest()[:16]


def _save_meta(path: Path, **arrays) -> None:
    tmp = path.with_name(path.stem + ".tmp.npz")
    np.savez(tmp, **arrays)
    tmp.replace(path)


def build_cache(cfg: dict, predictor, files: list[Path], workers: int = 6) -> dict:
    """Cache the top bird's crops of every photo; resumes where a stopped run left off."""
    size = predictor.img_size
    slots = len(cfg["predict"]["tta_pads"]) if cfg["predict"]["tta"] else 1
    sig = _signature(files, cfg, size)
    CACHE.mkdir(parents=True, exist_ok=True)
    crops_f, meta_f = CACHE / "field_test_crops.npy", CACHE / "field_test_meta.npz"
    shape = (len(files), slots, size, size, 3)

    fresh = True
    if crops_f.exists() and meta_f.exists():
        meta = np.load(meta_f)
        fresh = str(meta["signature"]) != sig or tuple(meta["shape"]) != shape
        if fresh:
            print("crop cache is for other photos or settings: rebuilding it")
    if fresh:
        arr = np.lib.format.open_memmap(crops_f, mode="w+", dtype=np.uint8, shape=shape)
        n_crops = np.full(len(files), -1, dtype=np.int8)  # -1: not done, 0: unreadable
        found = np.zeros(len(files), dtype=bool)
        mirror = np.zeros(len(files), dtype=bool)
    else:
        arr = np.lib.format.open_memmap(crops_f, mode="r+")
        n_crops, found, mirror = meta["n_crops"].copy(), meta["found"].copy(), meta["mirror"].copy()

    def save():
        arr.flush()
        state = {"n_crops": n_crops, "found": found, "mirror": mirror}
        _save_meta(meta_f, signature=sig, shape=np.array(shape), **state)

    todo = [int(i) for i in np.flatnonzero(n_crops < 0)]
    if todo:
        print(f"caching crops: {len(todo):,} of {len(files):,} photos to go")
        loader = DataLoader(
            _Photos(files, todo), batch_size=1, num_workers=workers, collate_fn=_first
        )
        t0 = time.time()
        try:
            for k, (i, pixels) in enumerate(loader, 1):
                if pixels is None:
                    n_crops[i] = 0
                    continue
                crops, ok, flip = predictor.top_bird_crops(Image.fromarray(pixels))
                for j, c in enumerate(crops):
                    arr[i, j] = np.asarray(c.convert("RGB"))
                n_crops[i], found[i], mirror[i] = len(crops), ok, flip
                if k % 500 == 0:
                    rate = k / (time.time() - t0)
                    left = (len(todo) - k) / rate / 60
                    print(f"  {k:,}/{len(todo):,} photos  {rate:.1f}/s  {left:.0f} min left")
                    save()
        finally:
            save()
    return {"crops": arr, "n_crops": n_crops, "found": found, "mirror": mirror}


# --------------------------------------------------------------------------- scoring


@torch.no_grad()
def score(model, cache: dict, batch: int = 64) -> np.ndarray:
    """(N, C) probabilities for every cached photo, as `Predictor.predict_proba` would give."""
    device = next(model.parameters()).device
    model.eval()
    mean = torch.tensor(model.mean, device=device).view(1, 3, 1, 1)
    std = torch.tensor(model.std, device=device).view(1, 3, 1, 1)
    arr, n_crops, mirror = cache["crops"], cache["n_crops"], cache["mirror"]
    slots = arr.shape[1]
    out = []
    for s in range(0, len(arr), batch):
        block = torch.from_numpy(np.ascontiguousarray(arr[s : s + batch])).to(device)
        b = block.shape[0]
        x = block.permute(0, 1, 4, 2, 3).reshape(b * slots, 3, *block.shape[2:4])
        x = x.float().div(255)
        x = torch.cat([x, x.flip(-1)])  # every crop also mirrored, as the TTA does
        p = model.predict_proba(((x - mean) / std).contiguous()).view(2, b, slots, -1)
        n = torch.from_numpy(n_crops[s : s + b].astype(np.int64)).to(device)
        flip = torch.from_numpy(mirror[s : s + b]).to(device)
        use = torch.arange(slots, device=device).view(1, slots) < n.view(b, 1)
        w = torch.stack([use, use & flip.view(b, 1)]).float()  # (2, b, slots)
        probs = (p * w[..., None]).sum((0, 2)) / w.sum((0, 2)).clamp(min=1)[:, None]
        out.append(probs.cpu().numpy())
    return np.concatenate(out)


def metrics(probs: np.ndarray, y: np.ndarray, hard: np.ndarray, classes: list[str]) -> dict:
    """Acceptance metrics on the tune (even) half, the test (odd) half and all photos."""
    pos = np.arange(len(y))
    out = {}
    for half, sel in (("tune", pos % 2 == 0), ("test", pos % 2 == 1), ("all", pos >= 0)):
        out[half] = {}
        for name, m in (("field_test", sel), ("field_hard", sel & hard)):
            s = evaluate.summarize(probs[m], y[m], classes)
            out[half][name] = {k: s[k] for k in KEYS}
    return out


# --------------------------------------------------------------------------- command


def _line(alpha: float, r: dict, chosen: bool = False) -> str:
    def cells(h):
        ft, fh = r[h]["field_test"], r[h]["field_hard"]
        return f"{ft['top1']:.4f}  {fh['acc@80']:.4f}  {ft['coverage_at_97']:.3f}"

    mark = "  <- chosen" if chosen else ""
    return f"  {alpha:4.2f}   {cells('tune')}   |   {cells('test')}{mark}"


def run(cfg: dict, alphas: list[float] | None = None) -> dict:
    from birdclf.model import BirdModel
    from birdclf.predict import Predictor

    w = cfg["wise"]
    alphas = sorted(set(alphas or w["alphas"]) | {0.0, 1.0})
    base = paths.TRAINING_MODELS / w["base"]
    if not base.exists():
        raise SystemExit(f"{base} not found: the fine-tuned weights to blend.")

    run_cfg = {**cfg, "predict": {**cfg["predict"], "model": w["base"]}}
    predictor = Predictor(run_cfg)
    model = predictor.model
    if model is None:
        raise SystemExit(f"{base} is not a fine-tuned BirdModel.")
    model.temperature = 1.0  # blends are compared uncalibrated; `evaluate --calibrate` sets it
    files, y, hard = _items(model.classes)
    cache = build_cache(run_cfg, predictor, files, w.get("workers", 6))
    keep = cache["n_crops"] > 0
    print(
        f"{int(keep.sum()):,} photos scored ({int(hard[keep].sum()):,} in field_hard); "
        f"tune = even positions, test = odd"
    )
    y, hard = y[keep], hard[keep]  # unreadable photos are scored (as zeros) and then dropped

    sig = _signature(files, run_cfg, predictor.img_size) + ":" + w["base"]
    saved = json.loads(SWEEP_JSON.read_text(encoding="utf-8")) if SWEEP_JSON.exists() else {}
    results = {float(a): r for a, r in saved.get("alphas", {}).items()}
    if saved.get("signature") != sig:
        results = {}

    ft_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    zs_state = pretrained_model(model.backbone_name, model.classes).state_dict()

    def write(chosen=None):
        data = {
            "signature": sig,
            "base": w["base"],
            "split": "tune = even positions in field_test order, test = odd",
            "objective": "tune field_test top1 + tune field_hard acc@80",
            "temperature": 1.0,
            "alphas": {str(a): results[a] for a in sorted(results)},
            "chosen": chosen,
        }
        tmp = SWEEP_JSON.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=1), encoding="utf-8")
        tmp.replace(SWEEP_JSON)

    for a in alphas:
        if a in results:
            print(f"alpha {a:.2f}: already scored")
            continue
        t0 = time.time()
        model.load_state_dict(blend_state(ft_state, zs_state, a))
        probs = score(model, cache, w.get("batch", 64))[keep]
        results[a] = metrics(probs, y, hard, model.classes)
        r = results[a]["tune"]
        print(
            f"alpha {a:.2f}: tune field_test top-1 {r['field_test']['top1']:.4f}  "
            f"field_hard acc@80 {r['field_hard']['acc@80']:.4f}  ({time.time() - t0:.0f} s)",
            flush=True,
        )
        write()

    best = choose(results)
    write(best)
    print("\n  alpha   TUNE: test top-1, hard acc@80, cov@97   |   TEST HALF: the same")
    for a in sorted(results):
        print(_line(a, results[a], a == best))
    gain = {
        k: results[best]["test"][s][m] - results[1.0]["test"][s][m]
        for k, (s, m) in {
            "field_test top-1": ("field_test", "top1"),
            "field_hard acc@80": ("field_hard", "acc@80"),
        }.items()
    }
    print(
        f"\nchosen alpha {best:.2f} on the tune half. On the test half vs the fine-tuned model: "
        + ", ".join(f"{k} {100 * v:+.2f} pt" for k, v in gain.items())
    )

    out = paths.TRAINING_MODELS / "bird_model_wise.pt"
    if best < 1.0:
        model.load_state_dict(blend_state(ft_state, zs_state, best))
        model.temperature = 1.0
        BirdModel.save(model, out)
        print(f"saved {out}; next: birdclf evaluate --set all --calibrate --model {out.name}")
    else:
        print("the fine-tuned model is best as it is: no blend saved")
    return {"chosen": best, "results": results}
