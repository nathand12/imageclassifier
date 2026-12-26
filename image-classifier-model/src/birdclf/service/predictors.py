"""The things that can classify an image: the real model, and a fake one for tests and demos.

Both have the same three parts, so the rest of the service does not care which one it has:
  - `check()`     raises when the model can't work right now, for /health
  - `info()`      a few facts about the model, for /health
  - `classify()`  takes a PIL image (already rotated upright), the file name and, when known,
                  the place as (latitude, longitude)
"""

import threading
import time
from typing import Protocol

from PIL import Image

from birdclf.service.schemas import Bird, Box, ClassifyResponse, Guess, HealthResponse, ImageSize

Place = tuple[float, float]  # latitude, longitude
CHECK_EVERY = 30.0  # seconds between real test predictions; /health is asked more often


class Predictor(Protocol):
    def info(self) -> HealthResponse: ...

    def check(self) -> None: ...

    def classify(
        self, img: Image.Image, filename: str, place: Place | None = None
    ) -> ClassifyResponse: ...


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

        from birdclf import cli, config, nobird
        from birdclf.predict import Predictor as BirdPredictor

        cfg = config.load()
        cli.set_offline("service", cfg)  # keeps Hugging Face offline, as the CLI does
        self._predictor = BirdPredictor(cfg)
        self._low_conf: float = cfg["predict"]["low_conf"]
        self._version = importlib.metadata.version("birdclf")
        # The GPU runs one photo at a time: a second request waits here.
        self._lock = threading.Lock()
        self._checked = 0.0
        if cfg["predict"].get("not_bird_check", True):
            nobird.get_check()  # loaded now, not in the middle of the first hard photo

    def check(self) -> None:
        """Classify one blank crop, so a lost GPU shows up here and not on the user's photo."""
        if time.monotonic() - self._checked < CHECK_EVERY:
            return
        if not self._lock.acquire(blocking=False):
            return  # busy with a photo: working
        try:
            size = self._predictor.img_size
            self._predictor.classify_crops([Image.new("RGB", (size, size))])
            self._checked = time.monotonic()
        finally:
            self._lock.release()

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
        with self._lock:
            results = self._predictor.predict_all(img, k=5, place=place)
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
                )
            )
        return ClassifyResponse(
            model_version=self._version,
            image=ImageSize(width=img.width, height=img.height),
            birds=birds,
        )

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
            )
            for label, conf, review, f in specs
        ]
        return ClassifyResponse(
            model_version="fake", image=ImageSize(width=w, height=h), birds=birds
        )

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
