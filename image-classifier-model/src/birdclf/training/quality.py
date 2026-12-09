"""Image-quality features of a bird photo: how small, sharp, backlit or cut off the bird is.

The same numbers are computed for your own camera photos and for iNaturalist candidates, so
`data/test_sets.py` can pick iNat images that are as imperfect as real field shots. Sharpness is
measured on the bird crop resized to a fixed size, which makes 2048 px iNat photos and 6000 px
camera frames comparable.
"""

import numpy as np
from PIL import Image

from birdclf import detection
from birdclf.imaging import load_image

FEATURES = ("box_frac", "det_conf", "sharpness", "exposure", "contrast", "edge_touch", "n_birds")
SHARPNESS_SIZE = 224  # the bird crop is resized to this before measuring the Laplacian
CROP_PAD = 0.1
LUMA_SIZE = 512  # longest side of the thumbnail used for exposure and contrast
EDGE_MARGIN = 0.01  # box within this fraction of the frame from a border => "touches the edge"

Detection = tuple[tuple[float, float, float, float], float]


def laplacian_variance(gray: np.ndarray) -> float:
    """Variance of the 4-neighbour Laplacian of a 2-D float array (high = sharp)."""
    if min(gray.shape) < 3:
        return 0.0
    c = gray[1:-1, 1:-1]
    lap = 4 * c - gray[:-2, 1:-1] - gray[2:, 1:-1] - gray[1:-1, :-2] - gray[1:-1, 2:]
    return float(lap.var())


def _gray(img: Image.Image) -> Image.Image:
    return img.convert("L")


def crop_sharpness(img: Image.Image, box) -> float:
    """Laplacian variance of the square crop around `box` (whole image if None), at 224 px."""
    if box is None:
        left, top, right, bottom = 0, 0, *img.size
    else:
        left, top, right, bottom = detection.square_box(box, img.size, CROP_PAD)
    crop = _gray(img.crop((left, top, right, bottom)))
    crop = crop.resize((SHARPNESS_SIZE, SHARPNESS_SIZE), Image.BICUBIC)
    return laplacian_variance(np.asarray(crop, dtype=np.float32))


def _luma_thumbnail(img: Image.Image) -> tuple[np.ndarray, float]:
    """Gray thumbnail in [0, 1] and its scale factor relative to `img`."""
    scale = min(1.0, LUMA_SIZE / max(img.size))
    size = (max(1, round(img.width * scale)), max(1, round(img.height * scale)))
    small = _gray(img).resize(size, Image.BILINEAR, reducing_gap=2.0)
    return np.asarray(small, dtype=np.float32) / 255.0, scale


def image_features(img: Image.Image, dets: list[Detection]) -> dict[str, float]:
    """Quality features given detections [(xyxy, conf), ...], best first (detect_birds output).

    box_frac     top box area / image area (0 if no bird)
    det_conf     detector confidence of the top box (0 if none; low = unclear subject)
    sharpness    Laplacian variance of the bird crop at 224 px (whole image if no bird)
    exposure     mean luminance inside the box minus outside, in [-1, 1] (negative = backlit)
    contrast     luminance standard deviation inside the box
    edge_touch   1 if the box is within 1% of a frame border (cut-off bird), else 0
    n_birds      number of detections
    """
    luma, scale = _luma_thumbnail(img)
    h, w = luma.shape
    if not dets:
        return {
            "box_frac": 0.0,
            "det_conf": 0.0,
            "sharpness": crop_sharpness(img, None),
            "exposure": 0.0,
            "contrast": float(luma.std()),
            "edge_touch": 0.0,
            "n_birds": 0.0,
        }

    (x1, y1, x2, y2), conf = dets[0]
    W, H = img.size
    x1, x2 = max(0.0, x1), min(float(W), x2)
    y1, y2 = max(0.0, y1), min(float(H), y2)
    inside = np.zeros((h, w), dtype=bool)
    ix1, iy1 = int(np.floor(x1 * scale)), int(np.floor(y1 * scale))
    ix2, iy2 = int(np.ceil(x2 * scale)), int(np.ceil(y2 * scale))
    inside[iy1:iy2, ix1:ix2] = True
    if inside.all() or not inside.any():
        exposure = 0.0
    else:
        exposure = float(luma[inside].mean() - luma[~inside].mean())
    contrast = float(luma[inside].std()) if inside.any() else float(luma.std())
    mx, my = EDGE_MARGIN * W, EDGE_MARGIN * H
    touches = x1 <= mx or y1 <= my or x2 >= W - mx or y2 >= H - my
    return {
        "box_frac": float(max(0.0, x2 - x1) * max(0.0, y2 - y1) / (W * H)),
        "det_conf": float(conf),
        "sharpness": crop_sharpness(img, (x1, y1, x2, y2)),
        "exposure": float(np.clip(exposure, -1.0, 1.0)),
        "contrast": contrast,
        "edge_touch": 1.0 if touches else 0.0,
        "n_birds": float(len(dets)),
    }


def score_image(path, cfg: dict) -> dict[str, float] | None:
    """Load a photo (RAW at half size) and compute its features; None if it can't be read."""
    try:
        img = load_image(path, half_raw=True)
    except Exception as e:  # corrupt download, unsupported RAW, ...
        print("skip", path, e)
        return None
    dets = detection.detect_birds(img, **cfg["detection"]["crop"])
    return image_features(img, dets)
