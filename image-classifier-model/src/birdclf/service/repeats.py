"""Finds photos that are basically the same picture as one just before, so the model can skip them.

Frames of a burst often show the same bird in the same pose. Before the model runs, each bird of
the earlier photo is searched in the new one by its pixels (a few milliseconds). When every bird is
there, the new photo gets the same answer, with the boxes moved to where the birds are now.

Only answers of the model itself are repeated, never a repeated one, so small changes do not add up.
A photo with an unsure bird is not repeated either: the next frame may be the one that is clear.

LIKENESS was measured on 113 photos (55 of them a few seconds after another): 0.90 repeats 18, all
with the right birds. Among 1,041 pairs of unrelated photos the highest value was 0.72.
"""

import threading
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field

import cv2
import numpy as np
from PIL import Image

from birdclf.service.schemas import Box, ClassifyResponse

SECONDS = 10  # at most this far apart
LIKENESS = 0.90  # correlation of the pixels of a bird; 1 is the same picture
SCALE = 4  # the pictures are compared at a quarter of their size
SMALLEST = 12  # pixels, at that size: a smaller bird is no proof
KEEP = 24  # pictures to remember, 1.6 MB each for 26 megapixels


@dataclass(eq=False)
class Shot:
    series: str  # photos with the same text may be compared: one user, one camera, one place
    taken: float  # seconds
    picture: np.ndarray
    answer: ClassifyResponse | None = field(default=None)

    def near(self, other: "Shot") -> bool:
        return self.series == other.series and abs(self.taken - other.taken) <= SECONDS


def shrink(img: Image.Image) -> np.ndarray:
    small = np.asarray(img.reduce(SCALE).convert("L"))
    return cv2.GaussianBlur(small, (0, 0), 1)  # less noise


class Repeats:
    def __init__(self) -> None:
        self._known: deque[Shot] = deque(maxlen=KEEP)
        self._running: list[Shot] = []
        self._changed = threading.Condition()

    @contextmanager
    def turn(self, shot: Shot) -> Iterator[None]:
        """Frames of one burst are looked at one by one, so each can repeat the one before."""
        with self._changed:
            self._changed.wait_for(lambda: not any(shot.near(other) for other in self._running))
            self._running.append(shot)
        try:
            yield
        finally:
            with self._changed:
                self._running.remove(shot)
                self._changed.notify_all()

    def add(self, shot: Shot, answer: ClassifyResponse) -> None:
        if answer.birds and not any(bird.needs_review for bird in answer.birds):
            shot.answer = answer
            with self._changed:
                self._known.append(shot)

    def find(self, shot: Shot) -> ClassifyResponse | None:
        """The answer for this photo if it repeats an earlier one, else None."""
        with self._changed:
            near = [other for other in self._known if other.near(shot)]
        near.sort(key=lambda other: abs(other.taken - shot.taken))
        for other in near:
            boxes = _find_birds(other, shot.picture)
            if boxes:
                birds = [
                    bird.model_copy(update={"box": box})
                    for bird, box in zip(other.answer.birds, boxes, strict=True)
                ]
                return other.answer.model_copy(update={"birds": birds, "repeated": True})
        return None


def _find_birds(known: Shot, picture: np.ndarray) -> list[Box] | None:
    """Where the birds of `known` are on this picture; None when one of them is not there."""
    if known.picture.shape != picture.shape:
        return None
    guess = _camera_shift(known.picture, picture)
    boxes = []
    for bird in known.answer.birds:
        box = _find_bird(known.picture, picture, bird.box, guess)
        if box is None or any(_overlap(box, other) > 0.5 for other in boxes):
            return None  # also when two birds were found at the same spot
        boxes.append(box)
    size = known.answer.image
    if any(b.x1 < 0 or b.y1 < 0 or b.x2 > size.width or b.y2 > size.height for b in boxes):
        return None
    return boxes


def _camera_shift(a: np.ndarray, b: np.ndarray) -> tuple[int, int]:
    a, b = (
        cv2.resize(p, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA).astype(np.float32)
        for p in (a, b)
    )
    (dx, dy), _ = cv2.phaseCorrelate(a, b, cv2.createHanningWindow(a.shape[::-1], cv2.CV_32F))
    return round(dx * 4), round(dy * 4)


def _find_bird(a: np.ndarray, b: np.ndarray, box: Box, shift: tuple[int, int]) -> Box | None:
    x1, y1, x2, y2 = (v // SCALE for v in (box.x1, box.y1, box.x2, box.y2))
    w, h = x2 - x1, y2 - y1
    bird = a[y1:y2, x1:x2]
    if min(w, h) < SMALLEST or bird.std() < 2:  # too small, or a plain area that fits anywhere
        return None
    reach = max(24, max(w, h) // 2)
    best, at = 0.0, (0, 0)
    for x, y in {(x1, y1), (x1 + shift[0], y1 + shift[1])}:  # the same spot; moved with the camera
        left, top = max(0, x - reach), max(0, y - reach)
        area = b[top : max(0, y + h + reach), left : max(0, x + w + reach)]
        if area.shape[0] < h or area.shape[1] < w:
            continue
        _, value, _, (fx, fy) = cv2.minMaxLoc(cv2.matchTemplate(area, bird, cv2.TM_CCOEFF_NORMED))
        if value > best:
            best, at = value, (left + fx - x1, top + fy - y1)
    if best < LIKENESS:
        return None
    dx, dy = at[0] * SCALE, at[1] * SCALE
    return Box(x1=box.x1 + dx, y1=box.y1 + dy, x2=box.x2 + dx, y2=box.y2 + dy)


def _overlap(a: Box, b: Box) -> float:
    w = min(a.x2, b.x2) - max(a.x1, b.x1)
    h = min(a.y2, b.y2) - max(a.y1, b.y1)
    if w <= 0 or h <= 0:
        return 0.0
    both = w * h
    return both / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - both)
