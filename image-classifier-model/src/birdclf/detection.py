"""YOLOv8 bird detection: find birds, crop to one, or score how likely a photo contains one.

The box geometry here (`square_box`, `crop_box`, `full_box`) is shared by inference
(`crop_bird`), dataset preparation (`training/prepare.py`) and training augmentation
(`augment.py`), so the crops the classifier is trained on are made exactly like the crops
it sees at prediction time.
"""

import numpy as np
from PIL import Image

from birdclf import gpu, paths

BIRD_CLASS = 14  # COCO "bird"
STRIP = 64  # rows copied at a time
_detectors: dict = {}  # weights file name -> loaded detector

Box = tuple[float, float, float, float]  # x1, y1, x2, y2 in pixels


def square_box(box: Box, img_wh: tuple[int, int], pad: float) -> tuple[int, int, int, int]:
    """Square crop around `box` with `pad` margin (fraction of the longer side, per edge).

    The square is shifted to stay inside the image instead of being clipped, so no gray
    padding is needed. If the square is larger than the image's shorter side it is shrunk to
    that side (still centered on the bird as far as possible).
    """
    x1, y1, x2, y2 = box
    w, h = img_wh
    side = min(max(x2 - x1, y2 - y1) * (1 + 2 * pad), w, h)
    side = max(side, 1.0)
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    left = min(max(cx - side / 2, 0.0), w - side)
    top = min(max(cy - side / 2, 0.0), h - side)
    s = int(round(side))
    left, top = int(round(left)), int(round(top))
    left, top = min(left, w - s), min(top, h - s)
    return left, top, left + s, top + s


def tile_grid(img_wh: tuple[int, int], overlap: float = 0.2) -> list[tuple[int, int, int, int]]:
    """Four overlapping tiles (2x2) covering the image, as (x1, y1, x2, y2)."""
    w, h = img_wh
    tw, th = int(w * (1 + overlap) / 2), int(h * (1 + overlap) / 2)
    xs, ys = (0, w - tw), (0, h - th)
    return [(x, y, x + tw, y + th) for y in ys for x in xs]


def get_detector(name: str | None = None):
    """The detector with weights `models/<name>` (default: the YOLOv8m in `paths.YOLO_WEIGHTS`).

    Any COCO-trained Ultralytics detector works: YOLOv8 / YOLO11 / YOLO26 or RT-DETR. Missing
    official weights are downloaded into models/ on first use.
    """
    name = name or paths.YOLO_WEIGHTS.name
    if name not in _detectors:
        from ultralytics import RTDETR, YOLO
        from ultralytics.utils.downloads import attempt_download_asset

        weights = paths.MODELS / name
        if not weights.exists():
            attempt_download_asset(str(weights))
        cls = RTDETR if name.startswith("rtdetr") else YOLO
        _detectors[name] = cls(str(weights))
    return _detectors[name]


def bird_score(img: Image.Image, imgsz: int = 1280, conf: float = 0.03) -> float:
    """Highest bird-detection confidence in the image (0.0 if none)."""
    res = get_detector()(img, imgsz=imgsz, conf=conf, classes=[BIRD_CLASS], verbose=False)[0]
    return float(res.boxes.conf.max()) if len(res.boxes) else 0.0


def full_box(img: Image.Image) -> Box:
    """The whole frame as a box. Cropping it gives the "no bird found" fallback."""
    return (0.0, 0.0, float(img.width), float(img.height))


def crop_box(img: Image.Image, box: Box, pad: float, out_size: int) -> Image.Image:
    """Square crop around `box` (see `square_box`), resized to `out_size` x `out_size`."""
    crop = img.crop(square_box(box, img.size, pad))
    return crop.resize((out_size, out_size), Image.Resampling.BICUBIC)


def _bgr(img: Image.Image) -> np.ndarray:
    """The pixels as the detector wants them: (height, width, BGR).

    Copied in strips. Python does nothing else during such a copy, so one long copy of a big
    photo would keep the GPU waiting for the next step of another photo.
    """
    rgb = img if img.mode == "RGB" else img.convert("RGB")
    w, h = img.size
    out = np.empty((h, w, 3), np.uint8)
    for y in range(0, h, STRIP):
        end = min(y + STRIP, h)
        strip = rgb.crop((0, y, w, end)).tobytes("raw", "BGR")
        out[y:end] = np.frombuffer(strip, np.uint8).reshape(end - y, w, 3)
    return out


def _detect(
    img: Image.Image, imgsz: int, conf: float, model: str | None = None
) -> list[tuple[Box, float]]:
    """One detector pass: every bird box with its confidence."""
    # The detector would make this same BGR copy itself, but slower and while holding the lock.
    pixels = _bgr(img)

    def run(_start: int, _end: int):
        detector = get_detector(model)
        res = detector(pixels, imgsz=imgsz, conf=conf, classes=[BIRD_CLASS], verbose=False)[0]
        if len(res.boxes) == 0:
            return [], []
        return res.boxes.xyxy.cpu().numpy(), res.boxes.conf.cpu().numpy()

    [(boxes, confs)] = gpu.in_parts(run, 1, 1)
    return [(tuple(float(v) for v in b), float(c)) for b, c in zip(boxes, confs, strict=True)]


def merge_boxes(dets: list[tuple[Box, float]], iou: float = 0.5) -> list[tuple[Box, float]]:
    """Non-maximum suppression: keep the most confident box of each overlapping group."""
    if not dets:
        return []
    boxes = np.array([d[0] for d in dets], dtype=float)
    confs = np.array([d[1] for d in dets], dtype=float)
    area = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
    order = confs.argsort()[::-1]
    keep = []
    while order.size:
        i, order = order[0], order[1:]
        keep.append(i)
        if not order.size:
            break
        w = np.minimum(boxes[i, 2], boxes[order, 2]) - np.maximum(boxes[i, 0], boxes[order, 0])
        h = np.minimum(boxes[i, 3], boxes[order, 3]) - np.maximum(boxes[i, 1], boxes[order, 1])
        inter = np.clip(w, 0, None) * np.clip(h, 0, None)
        union = area[i] + area[order] - inter
        overlap = np.divide(inter, union, out=np.zeros_like(inter), where=union > 0)
        order = order[overlap <= iou]
    return [(tuple(float(v) for v in boxes[i]), float(confs[i])) for i in keep]


def drop_nested(dets: list[tuple], nested: float = 0.7, union: bool = False) -> list[tuple]:
    """Remove boxes lying mostly inside a box kept earlier (in the given order).

    YOLO's NMS compares IoU, so a tight box around a bird inside a looser box around the same
    bird, or a box on part of a bird, survives it (low IoU). If more than `nested` of the smaller
    box's area overlaps an earlier box, it is a duplicate of that bird. With `union` the earlier
    box grows to cover both, so a part-box can't leave the rest of the bird out of the crop;
    otherwise the duplicate is just dropped. The first box is always kept. Each detection is a
    tuple starting with (box, confidence); any extra fields are kept.
    """
    kept: list[tuple] = []
    for d in dets:
        box = d[0]
        a = (box[2] - box[0]) * (box[3] - box[1])
        for i, k in enumerate(kept):
            kb = k[0]
            w = min(box[2], kb[2]) - max(box[0], kb[0])
            h = min(box[3], kb[3]) - max(box[1], kb[1])
            smaller = min(a, (kb[2] - kb[0]) * (kb[3] - kb[1]))
            if w > 0 and h > 0 and smaller > 0 and w * h / smaller > nested:
                if union:
                    grown = (min(box[0], kb[0]), min(box[1], kb[1]))
                    grown += (max(box[2], kb[2]), max(box[3], kb[3]))
                    kept[i] = (grown, *k[1:])
                break
        else:
            kept.append(tuple(d))
    return kept


def tile_detect(img: Image.Image, imgsz: int, conf: float, overlap: float, model=None):
    """Detect on each tile of a 2x2 grid; boxes mapped back to image coordinates."""
    dets = []
    for x0, y0, x1, y1 in tile_grid(img.size, overlap):
        for (bx1, by1, bx2, by2), c in _detect(img.crop((x0, y0, x1, y1)), imgsz, conf, model):
            dets.append(((bx1 + x0, by1 + y0, bx2 + x0, by2 + y0), c))
    return dets


def select_birds(
    full: list[tuple[Box, float]],
    tiles: list[tuple[Box, float]],
    conf: float = 0.15,
    tile: bool | str = True,
    nested: float = 0.7,
    rank: str = "prominence",
    extra_conf: float = 0.0,
    merge: str = "drop",
    birdness=None,
    min_birdness: float = 0.0,
    verify_scope: str = "all",
) -> list[tuple[Box, float]]:
    """Turn raw full-frame and tile detections into the final, ordered list of birds.

    1. Only boxes at or above `conf` count. Tile boxes are used when the full frame has none,
       or always (merged with the full-frame boxes) when `tile` is "always".
    2. If a `birdness` function is given (boxes -> 0..1 "is this a bird" scores, see
       `verify.py`), boxes below `min_birdness` are dropped: all of them (`verify_scope`
       "all") or only those after the first ("extras").
    3. `rank` orders the birds: "prominence" = confidence x area, "confidence", or
       "verified" = confidence x birdness.
    4. Boxes mostly inside an earlier box are merged into it (`drop_nested`, `merge` = "drop"
       or "union").
    5. Every box after the first must also reach `extra_conf`.

    Raw detections may come from a lower threshold than `conf` (NMS only lets higher-confidence
    boxes suppress lower ones, so filtering afterwards gives the same boxes). That lets
    `birdclf detcheck` replay settings without re-running the detector.
    """
    dets = [d for d in full if d[1] >= conf]
    if tile == "always":
        dets = merge_boxes(dets + [d for d in tiles if d[1] >= conf])
    elif not dets and tile:
        dets = merge_boxes([d for d in tiles if d[1] >= conf])
    use_birdness = birdness is not None and (min_birdness > 0 or rank == "verified")
    scores = birdness([d[0] for d in dets]) if use_birdness and dets else [1.0] * len(dets)
    dets = [(d[0], d[1], s) for d, s in zip(dets, scores, strict=True)]
    if use_birdness and min_birdness > 0 and verify_scope == "all":
        dets = [d for d in dets if d[2] >= min_birdness]
    if rank == "confidence":
        key = lambda d: d[1]  # noqa: E731
    elif rank == "verified":
        key = lambda d: d[1] * d[2]  # noqa: E731
    else:
        key = lambda d: d[1] * (d[0][2] - d[0][0]) * (d[0][3] - d[0][1])  # noqa: E731
    kept = drop_nested(sorted(dets, key=key, reverse=True), nested, union=merge == "union")
    extra_min = min_birdness if use_birdness and verify_scope == "extras" else 0.0
    kept = kept[:1] + [d for d in kept[1:] if d[1] >= extra_conf and d[2] >= extra_min]
    return [(d[0], d[1]) for d in kept]


def detect_birds(
    img: Image.Image,
    imgsz: int = 1280,
    conf: float = 0.15,
    tile: bool | str = True,
    tile_overlap: float = 0.2,
    nested: float = 0.7,
    rank: str = "prominence",
    extra_conf: float = 0.0,
    model: str | None = None,
    merge: str = "drop",
    min_birdness: float = 0.0,
    verify_scope: str = "all",
    verifier: str | None = None,
    **_,
) -> list[tuple[Box, float]]:
    """All birds as (box, confidence), the most prominent first (see `select_birds`).

    The full frame is scanned first with detector `model`. Only if that finds nothing and
    `tile` is set (or always, if `tile` is "always"), each tile of a 2x2 grid is scanned too
    (small birds in big frames), and the boxes are mapped back to image coordinates and
    de-duplicated. With `min_birdness` > 0 every box is also checked by the image-text model
    in `verify.py`. Extra keyword arguments are ignored so the whole `[detection.crop]` config
    section can be passed in.
    """
    full = _detect(img, imgsz, conf, model)
    want_tiles = tile == "always" or (tile and not full)
    tiles = tile_detect(img, imgsz, conf, tile_overlap, model) if want_tiles else []
    birdness = None
    if min_birdness > 0 or rank == "verified":
        from birdclf.verify import get_verifier

        check = get_verifier(verifier)
        birdness = lambda boxes: check.scores(img, boxes)  # noqa: E731
    return select_birds(
        full,
        tiles,
        conf,
        tile,
        nested,
        rank,
        extra_conf,
        merge,
        birdness,
        min_birdness,
        verify_scope,
    )


def crop_bird(
    img: Image.Image,
    imgsz: int = 1280,
    conf: float = 0.15,
    pad: float = 0.2,
    out_size: int = 336,
    tile: bool = True,
    tile_overlap: float = 0.2,
) -> tuple[Image.Image, bool]:
    """Return (crop, found): a square `out_size` crop around the most prominent bird.

    If no bird is detected the crop is the centered square of the whole frame, and
    `found` is False.
    """
    dets = detect_birds(img, imgsz=imgsz, conf=conf, tile=tile, tile_overlap=tile_overlap)
    if not dets:
        return crop_box(img, full_box(img), 0.0, out_size), False
    return crop_box(img, dets[0][0], pad, out_size), True
