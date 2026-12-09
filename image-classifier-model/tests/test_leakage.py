from pathlib import Path

import numpy as np
import pytest

from birdclf.training import leakage


def test_obs_id_comes_from_the_file_name():
    assert leakage.obs_id(Path("Anas/412304040_758636142.jpg")) == 412304040
    assert leakage.obs_id(Path("Anas/photo.jpg")) is None


def test_matched_gap_compares_within_species():
    # species 0: 3/3 seen vs 3/5 unseen; species 1: 1/3 vs 2/3; species 2 has no unseen photos
    correct = np.array([1, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1], dtype=float)
    species = np.array([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2])
    seen = np.array([1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1], dtype=bool)
    out = leakage.matched_gap(correct, species, seen, ~seen, min_n=3)
    assert out["species"] == 2
    assert out["gap"] == pytest.approx(((1 - 3 / 5) + (1 / 3 - 2 / 3)) / 2)
    lo, hi = out["ci95"]
    assert lo <= out["gap"] <= hi
