"""Backbone bake-off: the same linear probe on frozen features from each candidate backbone."""

import gc
import json

import numpy as np
import torch

from birdclf import paths
from birdclf.features import Backbone
from birdclf.training.train import cached_photos, embed_crops, fit_head, known_mask, val_scores

# EVA02 was pretrained on iNat2021, which holds observations created before 2021-01-01, so its
# val score is inflated on older observations. iNaturalist observation ids grow with creation
# time and every id >= this value was created on/after 2021-01-01; the bake-off picks its winner
# on those crops only. Override with `[bakeoff] unseen_after_obs_id`.
INAT2021_LAST_OBS_ID = 67_400_000


def obs_id(photo: str) -> int | None:
    """Observation id of a crop stem `<obs_id>_<photo_id>` (None if it doesn't parse)."""
    head = photo.split("_", 1)[0]
    return int(head) if head.isdecimal() else None


def post_cutoff_mask(photos, min_obs_id: int) -> np.ndarray:
    """True for photos whose observation id is >= `min_obs_id` (unparseable stems are False)."""
    ids = [obs_id(p) for p in photos]
    return np.array([i is not None and i >= min_obs_id for i in ids], dtype=bool)


def score_metrics(scores: np.ndarray, y: np.ndarray) -> dict:
    """Top-1/top-5 and accuracy-at-coverage for logits `scores` and int labels `y`."""
    from birdclf.training.evaluate import accuracy_at_coverage, topk_accuracy

    probs = torch.softmax(torch.tensor(scores), dim=-1).numpy()
    return {**topk_accuracy(scores, y), **accuracy_at_coverage(probs, y)}


def embed_ms_per_image(backbone_key: str) -> float | None:
    """Model-only embedding time per image, from the sidecar files `embed_crops` writes."""
    images = seconds = 0.0
    for split in ("train", "val"):
        meta = paths.EMBEDDINGS_ROOT / backbone_key / f"{split}.json"
        if not meta.exists():
            return None
        info = json.loads(meta.read_text())
        images, seconds = images + info["images"], seconds + info["model_seconds"]
    return 1000 * seconds / images if images else None


def probe(name: str, cfg: dict) -> dict:
    """Embed (cached), fit a head and score it on val crops for one backbone."""
    t = cfg["train"]
    backbone = Backbone(name)
    Xtr, ytr = embed_crops(backbone, "train", cfg)
    Xva, yva = embed_crops(backbone, "val", cfg)
    head = fit_head(
        Xtr, ytr, backbone.device, t["epochs"], t["lr"], t["weight_decay"], t["label_smoothing"]
    )
    scores, y = val_scores(head, Xva, yva)
    min_id = cfg["bakeoff"].get("unseen_after_obs_id", INAT2021_LAST_OBS_ID)
    photos = cached_photos(backbone.key, "val", yva)
    if photos is None:
        post = {"num_val": 0, "error": "val photo stems not aligned with cached embeddings"}
    else:
        late = post_cutoff_mask(photos, min_id)[known_mask(head, yva)]  # same rows as `y`
        post = {"min_obs_id": min_id, "num_val": int(late.sum())}
        if late.any():
            post.update(score_metrics(scores[late], y[late]))
    return {
        **score_metrics(scores, y),
        "val_post2021": post,
        "embed_ms_per_image": embed_ms_per_image(backbone.key),
        "feat_dim": int(Xtr.shape[1]),
        "img_size": backbone.img_size,
        "num_val": int(len(y)),
    }


def markdown_table(results: dict[str, dict]) -> str:
    """Results table; `top1 post-2021` (val crops newer than iNat2021) picks the winner."""
    cols = ["top5", "acc@50", "acc@80", "acc@90"]
    head = ["backbone", "top1 post-2021 (n) *", "top1 all", *cols, "ms/img", "input"]
    lines = ["| " + " | ".join(head) + " |", "|---|" + "---|" * (len(head) - 1)]
    for name, r in results.items():
        if "error" in r:
            lines.append(f"| {name} | " + " | ".join(["failed"] * (len(head) - 1)) + " |")
            continue
        post = r.get("val_post2021", {})
        post_cell = f"{post['top1']:.3f} ({post['num_val']})" if "top1" in post else "-"
        ms = r.get("embed_ms_per_image")
        cells = [post_cell, f"{r['top1']:.3f}" if "top1" in r else "-"]
        cells += [f"{r[c]:.3f}" if c in r else "-" for c in cols]
        cells += ["-" if ms is None else f"{ms:.1f}", f"{r['img_size']} px"]
        lines.append(f"| {name} | " + " | ".join(cells) + " |")
    lines.append("\n\\* winner is picked on post-2021 val crops (no iNat2021 leakage).")
    return "\n".join(lines)


def run(cfg: dict) -> dict:
    results: dict[str, dict] = {}
    for name in cfg["bakeoff"]["backbones"]:
        print(f"\n=== {name} ===")
        try:
            results[name] = probe(name, cfg)
        except Exception as e:  # one broken download shouldn't lose the other backbones
            print(f"{name} failed: {e!r}")
            results[name] = {"error": repr(e)}
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    paths.BAKEOFF_JSON.parent.mkdir(parents=True, exist_ok=True)
    paths.BAKEOFF_JSON.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print("\n" + markdown_table(results))
    print("\nsaved", paths.BAKEOFF_JSON)
    return results
