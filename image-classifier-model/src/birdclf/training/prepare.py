"""Turn downloaded iNaturalist photos into compact "context crops" for training.

Each photo goes through the same detector as inference. We keep a loose square crop around
the top bird (`prepare.context_pad`, at most `context_size` px) and record where the bird is
inside it in `crops.tsv`, so training can jitter the final crop box instead of baking in one
fixed crop. If no bird is found the whole image is kept and flagged `found=0`, mirroring the
full-frame fallback used at prediction time. The original is deleted afterwards to save disk.
"""

import csv
from pathlib import Path

from PIL import Image

from birdclf import paths
from birdclf.detection import Box, detect_birds, square_box
from birdclf.imaging import IMG_EXT, find_files, load_image

FIELDS = ["split", "species", "photo", "file", "found", "x1", "y1", "x2", "y2", "conf"]


def to_context(box: Box, context_xyxy: tuple[int, int, int, int], scale: float) -> Box:
    """Move `box` from image pixels into the (scaled) context crop, clamped to its extent."""
    cx1, cy1, cx2, cy2 = context_xyxy
    w, h = (cx2 - cx1) * scale, (cy2 - cy1) * scale
    x1, y1, x2, y2 = box
    return (
        min(max((x1 - cx1) * scale, 0.0), w),
        min(max((y1 - cy1) * scale, 0.0), h),
        min(max((x2 - cx1) * scale, 0.0), w),
        min(max((y2 - cy1) * scale, 0.0), h),
    )


def _shrink(img: Image.Image, longer_side: int) -> tuple[Image.Image, float]:
    """Downscale so the longer side is at most `longer_side` (never upscale)."""
    scale = min(1.0, longer_side / max(img.size))
    if scale == 1.0:
        return img, 1.0
    size = (max(1, round(img.width * scale)), max(1, round(img.height * scale)))
    return img.resize(size, Image.Resampling.LANCZOS), scale


def make_context(img: Image.Image, cfg: dict) -> tuple[Image.Image, Box, bool, float]:
    """Return (context image, bird box inside it, found, detector confidence)."""
    p = cfg["prepare"]
    dets = detect_birds(img, **cfg["detection"]["crop"])
    if not dets:
        small, _ = _shrink(img, p["context_size"])
        return small, (0.0, 0.0, float(small.width), float(small.height)), False, 0.0
    box, conf = dets[0]
    xyxy = square_box(box, img.size, p["context_pad"])
    crop = img.crop(xyxy)
    small, _ = _shrink(crop, p["context_size"])
    return small, to_context(box, xyxy, small.width / crop.width), True, conf


def _row(split: str, species: str, stem: str, found: bool, box: Box, conf: float) -> list:
    return [
        split,
        species,
        stem,
        f"{split}/{species}/{stem}.jpg",
        int(found),
        *(f"{v:.2f}" for v in box),
        f"{conf:.4f}",
    ]


def _writer(handle):
    return csv.writer(handle, delimiter="\t", lineterminator="\n")


def load_crop_rows(split: str | None = None) -> list[dict]:
    """Rows of crops.tsv (optionally only one split) with numeric columns converted."""
    if not paths.CROPS_TSV.exists():
        return []
    with paths.CROPS_TSV.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    out = []
    for r in rows:
        if split is not None and r["split"] != split:
            continue
        r["found"] = int(r["found"])
        for k in ("x1", "y1", "x2", "y2", "conf"):
            r[k] = float(r[k])
        out.append(r)
    return out


def prepare_species(species_dir, split: str, cfg: dict, done: set[str] | None = None) -> int:
    """Crop every image in one species folder; return the number of new crops.

    Resumable: photos already listed in crops.tsv (`done`, read from it when not given) are
    skipped. With `prepare.delete_originals` each original is removed once its row is saved.
    """
    species_dir = Path(species_dir)
    species = species_dir.name
    p = cfg["prepare"]
    if done is None:
        done = {r["photo"] for r in load_crop_rows(split) if r["species"] == species}

    out_dir = paths.CROPS / split / species
    out_dir.mkdir(parents=True, exist_ok=True)
    paths.CROPS_TSV.parent.mkdir(parents=True, exist_ok=True)
    is_new = not paths.CROPS_TSV.exists()
    count = 0
    with paths.CROPS_TSV.open("a", encoding="utf-8", newline="") as f:
        writer = _writer(f)
        if is_new:
            writer.writerow(FIELDS)
        for src in find_files(species_dir, IMG_EXT, recursive=False):
            if src.stem not in done:
                try:
                    img, box, found, conf = make_context(load_image(src), cfg)
                except Exception as e:  # corrupt download: leave it and move on
                    print("skip", src.name, e)
                    continue
                img.save(out_dir / f"{src.stem}.jpg", quality=p["jpeg_quality"])
                writer.writerow(_row(split, species, src.stem, found, box, conf))
                f.flush()
                count += 1
            if p["delete_originals"]:
                src.unlink()
    if p["delete_originals"] and not any(species_dir.iterdir()):
        species_dir.rmdir()
    return count


def run(cfg: dict) -> None:
    """Prepare every species folder under INAT_DATA/{train,val}."""
    done: dict[tuple[str, str], set[str]] = {}
    for r in load_crop_rows():
        done.setdefault((r["split"], r["species"]), set()).add(r["photo"])
    for split in ("train", "val"):
        folders = sorted(d for d in (paths.INAT_DATA / split).glob("*") if d.is_dir())
        for i, folder in enumerate(folders, 1):
            n = prepare_species(folder, split, cfg, done.get((split, folder.name), set()))
            print(f"[{split} {i}/{len(folders)}] {folder.name}: {n} crops")
