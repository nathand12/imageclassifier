"""Evaluate the bird classifier: metrics, calibration, and the val / field / CUB test sets.

`evaluate_set` runs the real pipeline (via `predict.Predictor`) on one test set and merges the
result into training/outputs/metrics.json. The metric helpers are pure numpy so they are easy
to test; `evaluate_embeddings` is the older frozen-feature probe evaluation used by the bake-off.
"""

import json
import math
from collections import Counter
from pathlib import Path

import numpy as np

from birdclf import detection, paths
from birdclf.imaging import find_files, load_image
from birdclf.labels import load_common_names, pretty

SETS = ("val", "field_test", "field_hard", "cub")
TARGET_ACCURACY = 0.97


def topk_accuracy(scores: np.ndarray, y: np.ndarray, ks=(1, 5)) -> dict[str, float]:
    """scores: (N, C), y: (N,) int class indices."""
    order = np.argsort(-scores, axis=1)
    return {f"top{k}": float((order[:, :k] == y[:, None]).any(1).mean()) for k in ks}


def per_class_accuracy(pred, true, classes, min_n: int = 3) -> list[tuple[float, str, int]]:
    """(accuracy, class, n) for classes with at least `min_n` examples, weakest first."""
    rows = []
    for c, name in enumerate(classes):
        mask = true == c
        if mask.sum() >= min_n:
            rows.append((float((pred[mask] == c).mean()), name, int(mask.sum())))
    return sorted(rows)


def confusion_pairs(pred, true, classes, n: int = 15) -> list[tuple[str, str, int]]:
    """Most frequent (true, predicted) mistakes."""
    counts = Counter((classes[t], classes[p]) for t, p in zip(true, pred, strict=True) if t != p)
    return [(a, b, k) for (a, b), k in counts.most_common(n)]


def load_split(split: str):
    fx, fy = paths.EMBEDDINGS / f"{split}_X.npy", paths.EMBEDDINGS / f"{split}_y.npy"
    if not (fx.exists() and fy.exists()):
        raise SystemExit(
            f"No cached {split} embeddings in {paths.EMBEDDINGS} -- run `birdclf train`."
        )
    return np.load(fx), np.load(fy)


def report(scores: np.ndarray, y: np.ndarray, classes: list[str], show: int = 15) -> dict:
    """Print and return metrics for (N, C) scores against int labels y."""
    names = load_common_names()
    metrics = topk_accuracy(scores, y)
    pred = scores.argmax(1)
    print(f"\n{len(classes)} species, {len(y)} validation images")
    print(f"top-1 accuracy {metrics['top1']:.3f}   top-5 accuracy {metrics['top5']:.3f}")

    weakest = per_class_accuracy(pred, y, classes)
    print("\nweakest species (accuracy, name, val images):")
    for acc, name, n in weakest[:show]:
        print(f"  {acc:.2f}  {pretty(name, names)}  ({n})")

    pairs = confusion_pairs(pred, y, classes, show)
    print("\nmost common confusions (true -> predicted):")
    for a, b, k in pairs:
        print(f"  {k:4d}x  {pretty(a, names)}  ->  {pretty(b, names)}")

    return {
        **metrics,
        "num_species": len(classes),
        "num_val_images": int(len(y)),
        "weakest_species": [{"species": s, "accuracy": a, "n": n} for a, s, n in weakest[:show]],
        "confusions": [{"true": a, "predicted": b, "count": k} for a, b, k in pairs],
    }


def accuracy_at_coverage(probs: np.ndarray, y: np.ndarray, coverages=(0.5, 0.8, 0.9, 1.0)) -> dict:
    """Top-1 accuracy on the most confident fraction of predictions: {"acc@50": ..., ...}."""
    conf = probs.max(1)
    correct = (probs.argmax(1) == y)[np.argsort(-conf, kind="stable")]
    out = {}
    for c in coverages:
        n = max(1, math.ceil(c * len(y)))
        out[f"acc@{round(c * 100)}"] = float(correct[:n].mean())
    return out


def threshold_for_accuracy(
    probs: np.ndarray, y: np.ndarray, target: float = TARGET_ACCURACY
) -> tuple[float, float]:
    """(threshold, coverage): the lowest confidence threshold whose accepted predictions
    (confidence >= threshold) are at least `target` accurate, and the share they cover.
    If no threshold reaches the target, returns (just above 1.0, 0.0)."""
    conf = probs.max(1)
    order = np.argsort(-conf, kind="stable")
    conf, correct = conf[order], (probs.argmax(1) == y)[order]
    acc = np.cumsum(correct) / np.arange(1, len(y) + 1)
    group_end = np.append(conf[1:] != conf[:-1], True)  # ties are accepted or rejected together
    ok = np.flatnonzero((acc >= target) & group_end)
    if len(ok) == 0:
        return math.nextafter(1.0, 2.0), 0.0
    k = int(ok[-1])
    return float(conf[k]), (k + 1) / len(y)


def _nll(log_probs: np.ndarray, y: np.ndarray, temperature: float) -> float:
    z = log_probs / temperature
    z = z - z.max(1, keepdims=True)
    log_softmax = z - np.log(np.exp(z).sum(1, keepdims=True))
    return float(-log_softmax[np.arange(len(y)), y].mean())


def fit_temperature(log_probs: np.ndarray, y: np.ndarray) -> float:
    """Temperature T minimising the NLL of softmax(log_probs / T) (>1 = model was overconfident).

    Pass logits or log-probabilities; a golden-section search over log T (the NLL is unimodal).
    """
    lo, hi = math.log(0.05), math.log(20.0)
    phi = (math.sqrt(5) - 1) / 2
    a, b = hi - phi * (hi - lo), lo + phi * (hi - lo)
    fa, fb = _nll(log_probs, y, math.exp(a)), _nll(log_probs, y, math.exp(b))
    for _ in range(60):
        if fa < fb:
            hi, b, fb = b, a, fa
            a = hi - phi * (hi - lo)
            fa = _nll(log_probs, y, math.exp(a))
        else:
            lo, a, fa = a, b, fb
            b = lo + phi * (hi - lo)
            fb = _nll(log_probs, y, math.exp(b))
    return float(math.exp((lo + hi) / 2))


def summarize(probs: np.ndarray, y: np.ndarray, classes: list[str], show: int = 15) -> dict:
    """Metrics for (N, C) probabilities against int labels y."""
    pred = probs.argmax(1)
    threshold, coverage = threshold_for_accuracy(probs, y)
    weakest = per_class_accuracy(pred, y, classes)
    pairs = confusion_pairs(pred, y, classes, show)
    return {
        **topk_accuracy(probs, y),
        **accuracy_at_coverage(probs, y),
        "threshold_at_97": threshold,
        "coverage_at_97": coverage,
        "num_images": int(len(y)),
        "num_species": int(len(np.unique(y))),
        "weakest_species": [{"species": s, "accuracy": a, "n": n} for a, s, n in weakest[:show]],
        "confusions": [{"true": a, "predicted": b, "count": k} for a, b, k in pairs],
    }


def evaluate_embeddings(head, X: np.ndarray, labels) -> dict:
    """Linear-probe metrics on cached embeddings `X` with string `labels` (bake-off, legacy)."""
    import torch

    idx = {c: i for i, c in enumerate(head.classes)}
    keep = np.array([str(c) in idx for c in labels])
    y = np.array([idx[str(c)] for c in np.asarray(labels)[keep]])
    with torch.no_grad():
        logits = head.logits(torch.tensor(X[keep], dtype=torch.float32))
    scores = logits.numpy()
    metrics = report(scores, y, head.classes)
    probs = torch.softmax(logits, dim=-1).numpy()
    metrics.update(accuracy_at_coverage(probs, y))
    metrics["temperature"] = fit_temperature(scores, y)
    return metrics


# --------------------------------------------------------------------------- test sets


def _iou(a, b) -> float:
    iw = min(a[2], b[2]) - max(a[0], b[0])
    ih = min(a[3], b[3]) - max(a[1], b[1])
    inter = max(0.0, iw) * max(0.0, ih)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def _val_probs(cfg: dict, predictor, batch: int = 32):
    """Probabilities for the val crops, cropped exactly like inference (augment.eval_crop)."""
    from PIL import Image

    from birdclf.training import augment
    from birdclf.training.prepare import load_crop_rows

    idx = {c: i for i, c in enumerate(predictor.classes)}
    rows = [r for r in load_crop_rows("val") if r["species"] in idx]
    pad, out_size = cfg["detection"]["crop"]["pad"], cfg["detection"]["crop"]["out_size"]
    probs = []
    for chunk in _chunks(rows, batch):
        crops = []
        for r in chunk:
            with Image.open(paths.CROPS / r["file"]) as im:
                box = (r["x1"], r["y1"], r["x2"], r["y2"])
                crops.append(
                    augment.eval_crop(im.convert("RGB"), box, bool(r["found"]), pad, out_size)
                )
        probs.append(predictor.classify_crops(crops))
    y = np.array([idx[r["species"]] for r in rows])
    found = np.array([r["found"] for r in rows], dtype=float)
    return (np.concatenate(probs) if probs else np.zeros((0, len(idx)))), y, found


def field_items(set_name: str) -> list[tuple[Path, str, tuple | None]]:
    """(image path, species, ground-truth box or None) for field_test / field_hard."""
    if set_name == "field_hard":
        if not paths.FIELD_HARD.exists():
            raise SystemExit(f"{paths.FIELD_HARD} not found -- run `birdclf build-testset`.")
        rels = [r for r in paths.FIELD_HARD.read_text(encoding="utf-8").split() if r]
        files = [paths.FIELD_TEST / r for r in rels]
    else:
        files = find_files(paths.FIELD_TEST, {".jpg", ".jpeg", ".png"})
    return [(p, p.parent.name, None) for p in files]


def _image_probs(items, predictor, cfg: dict, with_boxes: bool):
    idx = {c: i for i, c in enumerate(predictor.classes)}
    probs, y, found, ious = [], [], [], []
    for path, label, gt in items:
        if label not in idx:
            continue
        try:
            img = load_image(path)
        except Exception as e:
            print("skip", path, e)
            continue
        p, ok = predictor.predict_proba(img)
        probs.append(p)
        y.append(idx[label])
        found.append(float(ok))
        if with_boxes and gt is not None:
            dets = detection.detect_birds(img, **cfg["detection"]["crop"])
            ious.append(_iou(dets[0][0], gt) if dets else 0.0)
    probs = np.array(probs) if probs else np.zeros((0, len(idx)))
    return probs, np.array(y, dtype=int), np.array(found), np.array(ious)


def save_metrics(model: str, set_name: str, metrics: dict, path: Path | None = None) -> None:
    """Merge one set's metrics into metrics.json (layout {"model": ..., "sets": {...}})."""
    path = Path(path or paths.METRICS_JSON)
    data = {"model": model, "sets": {}}
    if path.exists():
        old = json.loads(path.read_text(encoding="utf-8"))
        if old.get("model") == model:
            data["sets"] = old.get("sets", {})
        else:
            print(f"model changed ({old.get('model')} -> {model}): earlier sets dropped")
    data["sets"][set_name] = metrics
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")  # a stop mid-write leaves the previous file intact
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(path)


def evaluate_set(cfg: dict, set_name: str, predictor=None) -> dict:
    """Evaluate the full pipeline on one set ("val", "field_test", "field_hard" or "cub").

    val runs the stored context crops through `Predictor.classify_crops`; the others run raw
    images through `Predictor.predict_proba` (detect, crop, TTA). Also reports the found rate,
    the confidence needed for 97% accuracy and, for val, the temperature that would still
    calibrate the predictor's output (1.0 = already calibrated). cub adds detector recall/IoU.
    """
    if set_name not in SETS:
        raise SystemExit(f"Unknown set {set_name!r}; choose from {', '.join(SETS)}.")
    if predictor is None:
        from birdclf.predict import Predictor

        predictor = Predictor(cfg)
    classes = predictor.classes

    ious = np.zeros(0)
    if set_name == "val":
        probs, y, found = _val_probs(cfg, predictor)
    else:
        if set_name == "cub":
            from birdclf.training import test_sets

            items = test_sets.load_cub(classes)
        else:
            items = field_items(set_name)
        probs, y, found, ious = _image_probs(items, predictor, cfg, with_boxes=set_name == "cub")
    if len(y) == 0:
        raise SystemExit(f"No images to evaluate for set {set_name!r}.")

    metrics = summarize(probs, y, classes)
    metrics["found_rate"] = float(found.mean())
    if set_name == "val":
        metrics["temperature"] = fit_temperature(np.log(np.clip(probs, 1e-12, 1.0)), y)
    if set_name == "cub":
        metrics["detector_recall_iou50"] = float((ious >= 0.5).mean())
        metrics["detector_mean_iou"] = float(ious.mean())
    print_summary(set_name, metrics)

    model = getattr(predictor, "model_name", cfg.get("model", {}).get("backbone", "unknown"))
    save_metrics(model, set_name, metrics)
    return metrics


def print_summary(set_name: str, m: dict, show: int = 10) -> None:
    names = load_common_names()
    print(f"\n== {set_name}: {m['num_images']} images, {m['num_species']} species")
    print(f"top-1 {m['top1']:.3f}   top-5 {m['top5']:.3f}   found {m.get('found_rate', 1):.3f}")
    print(
        "accuracy at coverage: "
        + "  ".join(f"{k[4:]}%={v:.3f}" for k, v in m.items() if k.startswith("acc@"))
    )
    print(
        f"97% accuracy needs confidence >= {m['threshold_at_97']:.3f} "
        f"(coverage {m['coverage_at_97']:.2f})"
    )
    for key, label in (
        ("detector_recall_iou50", "detector recall@IoU0.5"),
        ("detector_mean_iou", "mean IoU"),
        ("temperature", "temperature"),
    ):
        if key in m:
            print(f"{label} {m[key]:.3f}")
    print("weakest species:")
    for w in m["weakest_species"][:show]:
        print(f"  {w['accuracy']:.2f}  {pretty(w['species'], names)}  ({w['n']})")


def run() -> dict:
    """Legacy: evaluate the saved linear probe on the cached validation embeddings."""
    from birdclf.classifier import LinearHead

    head = LinearHead.load()
    X, labels = load_split("val")
    metrics = evaluate_embeddings(head, X, labels)
    save_metrics("linear-probe", "val", metrics)
    print("\nsaved", paths.METRICS_JSON)
    return metrics
