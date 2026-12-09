import sys
from pathlib import Path

# allow `pytest` without `pip install -e .`
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _runs_in_tmp(tmp_path, monkeypatch):
    """Commands run by tests record their runs in a temp folder, never in outputs/runs."""
    from birdclf import paths

    monkeypatch.setattr(paths, "RUNS", tmp_path / "runs")


@pytest.fixture(autouse=True)
def _no_trained_not_bird_check(tmp_path, monkeypatch):
    """Tests never load the real not-a-bird check (and its 1.7 GB image-text model)."""
    from birdclf import nobird

    monkeypatch.setattr(nobird, "HEAD", tmp_path / "no_nobird_head.pt")
    monkeypatch.setattr(nobird, "_check", None)


@pytest.fixture(autouse=True)
def _training_folder_in_tmp(tmp_path, monkeypatch):
    """Tests never read or write the real models/ or training/ folders."""
    from birdclf import paths

    monkeypatch.setattr(paths, "MODELS", tmp_path / "models")
    monkeypatch.setattr(paths, "BIRD_MODEL", tmp_path / "models" / "bird_model.pt")

    root = tmp_path / "training"
    monkeypatch.setattr(paths, "TRAINING", root)
    monkeypatch.setattr(paths, "TRAINING_MODELS", root / "models")
    monkeypatch.setattr(paths, "TRAINING_OUTPUTS", root / "outputs")
    monkeypatch.setattr(paths, "METRICS_JSON", root / "outputs" / "metrics.json")
    monkeypatch.setattr(paths, "BAKEOFF_JSON", root / "outputs" / "bakeoff.json")
    monkeypatch.setattr(paths, "CLASSIFIER", root / "models" / "classifier_inat.pt")
