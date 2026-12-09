"""Validate the dataset: per-species counts from crops.tsv, else a scan of the raw images."""

import shutil
from collections import defaultdict

from PIL import Image

from birdclf import paths


def _report_small(counts: dict[str, dict[str, int]], cfg: dict) -> dict[str, dict[str, int]]:
    min_train, min_val = cfg["check"]["min_train"], cfg["check"]["min_val"]
    small = {c: v for c, v in counts.items() if v["train"] < min_train or v["val"] < min_val}
    total = sum(v["train"] + v["val"] for v in counts.values())
    print(
        f"{len(counts)} species, {total} images, {len(small)} below the minimums "
        f"(train>={min_train}, val>={min_val})"
    )
    for c, v in sorted(small.items()):
        print(f"  {c}: train={v['train']} val={v['val']}")
    return small


def check_crops(cfg: dict) -> None:
    """Counts and bird-found rate per species from the prepared crops."""
    from birdclf.training.prepare import load_crop_rows

    counts: dict[str, dict[str, int]] = defaultdict(lambda: {"train": 0, "val": 0})
    found: dict[str, int] = defaultdict(int)
    for r in load_crop_rows():
        if r["split"] in ("train", "val"):
            counts[r["species"]][r["split"]] += 1
            found[r["species"]] += r["found"]
    _report_small(counts, cfg)

    n_all = sum(v["train"] + v["val"] for v in counts.values())
    print(f"\nbird found in {sum(found.values())}/{n_all} crops")
    low = sorted(
        (found[c] / (v["train"] + v["val"]), c) for c, v in counts.items() if v["train"] + v["val"]
    )
    print("lowest detection rates:")
    for rate, c in low[:10]:
        print(f"  {rate:.2f}  {c}  (train={counts[c]['train']} val={counts[c]['val']})")


def check_raw(cfg: dict, remove_small: bool) -> None:
    """Delete corrupt raw images and report species below the minimum counts."""
    counts: dict[str, dict[str, int]] = {}
    for split in ("train", "val"):
        split_dir = paths.INAT_DATA / split
        if not split_dir.exists():
            continue
        for cls in sorted(d for d in split_dir.iterdir() if d.is_dir()):
            n = 0
            for f in cls.glob("*"):
                try:
                    with Image.open(f) as im:
                        im.verify()
                    n += 1
                except Exception:
                    print("corrupt, removing:", f)
                    f.unlink()
            counts.setdefault(cls.name, {"train": 0, "val": 0})[split] = n

    if sum(v["train"] + v["val"] for v in counts.values()) == 0:
        print(f"WARNING: no images in {paths.INAT_DATA}. Run `birdclf fetch` to download them.")
        if paths.EMBEDDINGS.exists():
            print(f"(Training can still use the cached embeddings in {paths.EMBEDDINGS}.)")
        return

    small = _report_small(counts, cfg)
    if remove_small and small:
        for c in small:
            for split in ("train", "val"):
                shutil.rmtree(paths.INAT_DATA / split / c, ignore_errors=True)
        print("removed", len(small), "species from both splits")


def run(cfg: dict, remove_small: bool = False) -> None:
    if paths.CROPS_TSV.exists():
        if remove_small:
            print("--remove-small only applies to raw images; the crops in crops.tsv are kept.")
        check_crops(cfg)
    else:
        check_raw(cfg, remove_small)
