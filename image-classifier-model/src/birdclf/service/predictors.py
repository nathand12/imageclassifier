"""The things that can classify an image: the real model, and a fake one for tests and demos.

Both have the same four parts, so the rest of the service does not care which one it has:
  - `check()`     raises when the model can't work right now, for /health
  - `info()`      a few facts about the model, for /health
  - `classify()`  takes a PIL image (already rotated upright), the file name and, when known,
                  the place as (latitude, longitude)
  - `fingerprints()`  takes such an image and the boxes of birds that were found on it before
"""

import base64
import hashlib
import time
from typing import Protocol

import numpy as np
from PIL import Image

from birdclf.service.schemas import Bird, Box, ClassifyResponse, Guess, HealthResponse, ImageSize

Place = tuple[float, float]  # latitude, longitude
CHECK_EVERY = 30.0  # seconds between real test predictions; /health is asked more often
IDLE_AFTER = 20.0  # seconds without a photo until spare GPU memory goes back to other programs


class Predictor(Protocol):
    def info(self) -> HealthResponse: ...

    def check(self) -> None: ...

    def classify(
        self, img: Image.Image, filename: str, place: Place | None = None
    ) -> ClassifyResponse: ...

    def fingerprints(self, img: Image.Image, boxes: list[Box]) -> list[str]: ...


def encode(vector: np.ndarray) -> str:
    return base64.b64encode(vector.astype("<f4").tobytes()).decode("ascii")


def clamp_box(box: tuple[float, float, float, float], width: int, height: int) -> Box:
    """Round a float box to whole pixels and keep it inside the image."""
    x1, y1, x2, y2 = box

    def clamp(value: float, limit: int) -> int:
        return max(0, min(limit, round(value)))

    return Box(x1=clamp(x1, width), y1=clamp(y1, height), x2=clamp(x2, width), y2=clamp(y2, height))


class RealPredictor:
    """Wraps birdclf's `Predictor.predict_all`. Built once, when the service starts."""

    def __init__(self) -> None:
        # Imported here so the fake mode and the tests never import torch.
        import importlib.metadata

        from birdclf import cli, config, gpu, nobird
        from birdclf.predict import Predictor as BirdPredictor

        gpu.leave_room()
        cfg = config.load()
        cli.set_offline("service", cfg)  # keeps Hugging Face offline, as the CLI does
        self._predictor = BirdPredictor(cfg)
        self._low_conf: float = cfg["predict"]["low_conf"]
        self._version = importlib.metadata.version("birdclf")
        self._gpu = gpu  # its lock is held only during model calls
        self._checked = 0.0
        self._used = 0.0  # when the last photo was looked at; 0 = its memory was given back
        if cfg["predict"].get("not_bird_check", True):
            nobird.get_check()  # loaded now, not in the middle of the first hard photo

    def check(self) -> None:
        """Classify one blank crop, so a lost GPU shows up here and not on the user's photo."""
        if self._used and time.monotonic() - self._used > IDLE_AFTER:
            self._used = 0.0
            self._gpu.give_back()
        if time.monotonic() - self._checked < CHECK_EVERY:
            return
        if not self._gpu.LOCK.acquire(blocking=False):
            return  # busy with a photo: working
        try:
            size = self._predictor.img_size
            self._predictor.classify_crops([Image.new("RGB", (size, size))])
            self._checked = time.monotonic()
        finally:
            self._gpu.LOCK.release()

    def info(self) -> HealthResponse:
        p = self._predictor
        return HealthResponse(
            status="ok",
            model=p.model_name,
            model_version=self._version,
            device=str(p.device),
            species_count=len(p.classes),
        )

    def classify(
        self, img: Image.Image, filename: str, place: Place | None = None
    ) -> ClassifyResponse:
        results = self._predictor.predict_all(img, k=5, place=place)
        self._used = time.monotonic()
        birds = []
        for r in results:
            # `found` False = whole-frame guess, `not_bird` = rejected box: neither is a bird.
            if not r["found"] or r.get("not_bird"):
                continue
            guesses = [
                Guess(label=label, common_name=self._common_name(label), confidence=conf)
                for label, conf in r["top"]
            ]
            birds.append(
                Bird(
                    box=clamp_box(r["box"], img.width, img.height),
                    detector_confidence=r["det_conf"],
                    needs_review=guesses[0].confidence < self._low_conf,
                    top=guesses,
                    fingerprint=encode(r["fingerprint"]),
                )
            )
        return ClassifyResponse(
            model_version=self._version,
            image=ImageSize(width=img.width, height=img.height),
            birds=birds,
        )

    def fingerprints(self, img: Image.Image, boxes: list[Box]) -> list[str]:
        return [encode(self._predictor.fingerprint(img, (b.x1, b.y1, b.x2, b.y2))) for b in boxes]

    def _common_name(self, label: str) -> str:
        # If the label has no common name, fall back to the scientific name.
        return self._predictor.names.get(label) or label.replace("_", " ")


# --- the fake ---------------------------------------------------------------------------------

FAKE_NAMES = {
    "Turdus_migratorius": "American Robin",
    "Cyanocitta_cristata": "Blue Jay",
    "Cardinalis_cardinalis": "Northern Cardinal",
    "Sialia_sialis": "Eastern Bluebird",
    "Poecile_atricapillus": "Black-capped Chickadee",
    "Zenaida_macroura": "Mourning Dove",
}

# (label, confidence, needs_review, box as fractions of the image: x1, y1, x2, y2)
ONE_BIRD = [("Turdus_migratorius", 0.94, False, (0.30, 0.20, 0.55, 0.60))]
THREE_BIRDS = [
    ("Turdus_migratorius", 0.94, False, (0.05, 0.10, 0.30, 0.50)),
    ("Cyanocitta_cristata", 0.71, True, (0.40, 0.15, 0.60, 0.45)),
    ("Cardinalis_cardinalis", 0.97, False, (0.65, 0.30, 0.95, 0.80)),
]


class FakePredictor:
    """No model at all: the answer depends only on the file name."""

    def info(self) -> HealthResponse:
        return HealthResponse(
            status="ok", model="fake", model_version="fake", device="none", species_count=3
        )

    def check(self) -> None:
        pass

    def classify(
        self, img: Image.Image, filename: str, place: Place | None = None
    ) -> ClassifyResponse:
        name = filename.lower()
        if "empty" in name:
            specs = []
        elif "multi" in name:
            specs = THREE_BIRDS
        else:
            specs = ONE_BIRD
        w, h = img.width, img.height
        birds = [
            Bird(
                box=clamp_box((f[0] * w, f[1] * h, f[2] * w, f[3] * h), w, h),
                detector_confidence=0.9,
                needs_review=review,
                top=self._guesses(label, conf),
                fingerprint=self._fingerprint(label),
            )
            for label, conf, review, f in specs
        ]
        return ClassifyResponse(
            model_version="fake", image=ImageSize(width=w, height=h), birds=birds
        )

    def fingerprints(self, img: Image.Image, boxes: list[Box]) -> list[str]:
        return [self._fingerprint(ONE_BIRD[0][0]) for _ in boxes]

    def _fingerprint(self, label: str) -> str:
        """Birds of one species look the same, those of two species do not."""
        digest = hashlib.sha256(label.encode()).digest()
        vector = np.frombuffer(digest, np.uint8).astype(np.float32) - 127.5
        return encode(vector / np.linalg.norm(vector))

    def _guesses(self, label: str, conf: float) -> list[Guess]:
        """Five guesses: the given one first, then four others with falling confidence."""
        others = [name for name in FAKE_NAMES if name != label][:4]
        rest = (1 - conf) / 2  # what is left is shared out, halving each time
        guesses = [Guess(label=label, common_name=FAKE_NAMES[label], confidence=conf)]
        for name in others:
            rest /= 2
            guesses.append(
                Guess(label=name, common_name=FAKE_NAMES[name], confidence=round(rest, 4))
            )
        return guesses
