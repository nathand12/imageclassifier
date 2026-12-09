import pytest

from birdclf import nobird
from birdclf.training import nobird_train

LOW = 0.932


def test_confident_birds_are_never_rejected():
    assert not nobird.is_not_bird(0.95, 0.0, LOW)


def test_clear_non_birds_in_review_are_rejected():
    assert nobird.is_not_bird(0.05, 0.01, LOW)  # a post: unsure species, clearly not a bird


def test_clear_birds_in_review_are_kept():
    assert not nobird.is_not_bird(0.2, 0.95, LOW)  # a blurry bird: unsure species, clearly a bird


def test_auc_counts_ties_as_half():
    assert nobird_train.auc([0.9, 0.5], [0.5, 0.1]) == pytest.approx(0.875)
