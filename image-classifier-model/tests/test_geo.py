"""The place check, on a made-up grid and on the real file."""

import numpy as np
import pytest

from birdclf import geo


@pytest.fixture
def grid(monkeypatch):
    squares = {(40, -80): (5000, frozenset({0})), (40, -75): (5000, frozenset({1}))}
    data = {"step": 5, "labels": ["here", "next_door", "far_away"], "squares": squares}
    monkeypatch.setattr(geo, "_grid", lambda: data)


def test_factors_by_distance(grid):
    classes = ["far_away", "here", "next_door", "not_in_grid"]
    found = geo.weights(classes, 43.6, -79.4)
    assert found.tolist() == [geo.ABSENT, 1.0, geo.NEARBY, 1.0]


def test_no_answer_where_there_are_few_records(grid):
    assert geo.weights(["here"], 10, 20) is None


def test_apply_can_change_the_winner_but_never_makes_it_surer():
    probs = geo.apply(np.array([0.6, 0.4]), np.array([0.02, 1.0]))
    assert probs.argmax() == 1 and probs[1] == pytest.approx(0.4)
    look_alike = geo.apply(np.array([0.59, 0.35, 0.06]), np.array([1.0, 0.02, 1.0]))
    assert look_alike[0] == pytest.approx(0.59) and look_alike[1] < 0.02
    assert geo.apply(probs, None) is probs


def test_real_grid_knows_that_cardinals_live_in_ontario_and_not_in_alaska():
    classes = ["Cardinalis_cardinalis"]
    assert geo.weights(classes, 43.7, -79.4)[0] == 1.0
    assert geo.weights(classes, 64.8, -147.7)[0] == geo.ABSENT
