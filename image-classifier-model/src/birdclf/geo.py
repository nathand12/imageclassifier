"""Where was the photo taken? Species never recorded around there become much less likely.

`assets/range_grid.json` lists, for every 5 x 5 degree square of North America and Hawaii, which of
our species iNaturalist has research-grade records of (built by `training/range_grid.py`). It is a
local file: a photo's place is never sent anywhere.

A species is made less likely, never impossible. A clear photo of a bird far from home keeps its
name, but drops below the review threshold, so the user is asked to look twice.
"""

import json
import math
from functools import lru_cache
from pathlib import Path

import numpy as np

GRID = Path(__file__).parent / "assets" / "range_grid.json"

# Measured on 668 new iNaturalist photos: 594 named right instead of 590, and 24 confident
# mistakes instead of 26.
ABSENT = 0.02  # never recorded in this square or the ones around it
NEARBY = 0.2  # recorded only in a neighbouring square
MIN_RECORDS = 2000  # with fewer records than this, a missing species says little


@lru_cache(maxsize=1)
def _grid() -> dict:
    data = json.loads(GRID.read_text(encoding="utf-8"))
    data["squares"] = {
        tuple(int(n) for n in key.split(",")): (square["records"], frozenset(square["species"]))
        for key, square in data["squares"].items()
    }
    return data


def weights(classes: list[str], lat: float, lon: float) -> np.ndarray | None:
    """One factor per class for this place, or None where the records say too little."""
    grid = _grid()
    step, squares = grid["step"], grid["squares"]
    row, col = math.floor(lat / step) * step, math.floor(lon / step) * step
    around = [
        squares.get((row + dy, col + dx), (0, frozenset()))
        for dy in (-step, 0, step)
        for dx in (-step, 0, step)
    ]
    if sum(records for records, _ in around) < MIN_RECORDS:
        return None
    here_records, here = squares.get((row, col), (0, frozenset()))
    nearby = frozenset().union(*(species for _, species in around))
    if here_records < MIN_RECORDS:
        here = nearby
    ids = {label: i for i, label in enumerate(grid["labels"])}

    def factor(label: str) -> float:
        i = ids.get(label)
        if i is None or i in here:  # a label the grid does not know is left alone
            return 1.0
        return NEARBY if i in nearby else ABSENT

    return np.array([factor(label) for label in classes])


def apply(probs: np.ndarray, factors: np.ndarray | None) -> np.ndarray:
    """Probabilities times the factors, scaled up again, but never above what the picture gave.

    The place can rule a species out, not vouch for one. Without that limit, two look-alikes at 59%
    and 35% became 94% and 1% where only the first lives, and the name counted as certain (33
    confident mistakes instead of 24).
    """
    if factors is None:
        return probs
    weighted = probs * factors
    total = weighted.sum()
    return np.minimum(weighted / total, probs) if total > 0 else probs
