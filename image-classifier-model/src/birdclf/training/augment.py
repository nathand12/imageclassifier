"""Crop makers for training and evaluation.

`eval_crop` is the deterministic crop used at validation and prediction time. `FieldAugment`
starts from the same stored context crop but jitters the box and degrades the picture the way
real camera shots differ from clean iNaturalist portraits (small, soft, off-center, noisy).
Both build the final square with `detection.square_box`, so geometry never drifts from
inference.
"""

import io
import random

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

from birdclf.detection import Box, square_box

COLOR_JITTER = 0.3  # brightness / contrast / saturation factor range: 1 +- this
HUE_SHIFT = 0.03  # fraction of the hue circle
JPEG_QUALITY = (30, 90)
BLUR_SIGMA = (0.5, 2.5)


def eval_crop(img: Image.Image, box: Box, found: bool, pad: float, out_size: int) -> Image.Image:
    """Square crop around the bird, or around the whole frame when no bird was found."""
    if not found:
        box, pad = (0.0, 0.0, float(img.width), float(img.height)), 0.0
    crop = img.crop(square_box(box, img.size, pad))
    return crop.resize((out_size, out_size), Image.BICUBIC)


def _rotate_about(img: Image.Image, angle: float, center: tuple[float, float]) -> Image.Image:
    """Rotate around `center`, filling exposed corners by reflecting the picture."""
    import cv2

    matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
    out = cv2.warpAffine(
        np.asarray(img),
        matrix,
        img.size,
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REFLECT_101,
    )
    return Image.fromarray(out)


def _shift_hue(img: Image.Image, amount: float) -> Image.Image:
    """Rotate the hue by `amount` of the color circle."""
    h, s, v = img.convert("HSV").split()
    k = round(amount * 256)
    h = h.point([(i + k) % 256 for i in range(256)])
    return Image.merge("HSV", (h, s, v)).convert("RGB")


class FieldAugment:
    """Randomly re-crop and degrade a context crop. Call with (img, box, found) -> PIL image.

    Pass `seed` for reproducible output. With `seed=None` each process (e.g. each DataLoader
    worker) draws its own randomness the first time it is called.
    """

    def __init__(self, cfg_augment: dict, out_size: int, seed: int | None = None):
        self.cfg = cfg_augment
        self.out_size = out_size
        self.seed = seed
        self._rng: random.Random | None = None

    def __getstate__(self):
        return {**self.__dict__, "_rng": None}  # workers must not share the parent's rng state

    @property
    def rng(self) -> random.Random:
        if self._rng is None:
            self._rng = random.Random(self.seed)
        return self._rng

    def __call__(self, img: Image.Image, box: Box, found: bool) -> Image.Image:
        c, rng = self.cfg, self.rng
        if not found:
            box = (0.0, 0.0, float(img.width), float(img.height))
        x1, y1, x2, y2 = box
        size = max(x2 - x1, y2 - y1)
        cx = (x1 + x2) / 2 + rng.uniform(-c["shift"], c["shift"]) * size
        cy = (y1 + y2) / 2 + rng.uniform(-c["shift"], c["shift"]) * size
        angle = rng.uniform(-c["rotate_deg"], c["rotate_deg"])
        pad = rng.uniform(*c["pad_range"])

        if abs(angle) > 0.1:
            img = _rotate_about(img.convert("RGB"), angle, (cx, cy))
        jittered = (cx - (x2 - x1) / 2, cy - (y2 - y1) / 2, cx + (x2 - x1) / 2, cy + (y2 - y1) / 2)
        crop = img.crop(square_box(jittered, img.size, pad))
        out = crop.resize((self.out_size, self.out_size), Image.BICUBIC)
        return self._degrade(out)

    def _degrade(self, img: Image.Image) -> Image.Image:
        c, rng = self.cfg, self.rng
        if rng.random() < 0.5:
            img = img.transpose(Image.FLIP_LEFT_RIGHT)
        for enhancer in (ImageEnhance.Brightness, ImageEnhance.Contrast, ImageEnhance.Color):
            img = enhancer(img).enhance(1 + rng.uniform(-COLOR_JITTER, COLOR_JITTER))
        img = _shift_hue(img, rng.uniform(-HUE_SHIFT, HUE_SHIFT))
        if rng.random() < c["blur_p"]:
            img = img.filter(ImageFilter.GaussianBlur(rng.uniform(*BLUR_SIGMA)))
        if rng.random() < c["downscale_p"]:
            small = max(8, int(self.out_size * rng.uniform(c["downscale_min"], 1.0)))
            img = img.resize((small, small), Image.BILINEAR).resize(img.size, Image.BICUBIC)
        if rng.random() < c["jpeg_p"]:
            buf = io.BytesIO()
            img.save(buf, "JPEG", quality=rng.randint(*JPEG_QUALITY))
            img = Image.open(buf).convert("RGB")
        return img


def random_erasing(cfg_augment: dict):
    """Tensor-level occlusion (branches, leaves): erase a random rectangle with probability p."""
    from torchvision import transforms as T

    return T.RandomErasing(p=cfg_augment["erase_p"], scale=(0.02, 0.2), ratio=(0.3, 3.3), value=0)
