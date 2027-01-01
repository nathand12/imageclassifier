"""The photo folders you classify are read-only to birdclf: nothing is deleted, changed or added.

Runs every command that reads your photos (filter, batch, report, predict) on a temporary
folder and compares each file's bytes, size and modification time, and the folder listing,
before and after. Models and the detector are faked, so this runs without weights or a GPU.
"""

import hashlib
import os

import numpy as np
import pytest
from PIL import Image

from birdclf import config, detection, paths, predict
from birdclf.predict import Predictor


def snapshot(folder):
    out = {}
    for root, dirs, files in os.walk(folder):
        for name in dirs + files:
            p = os.path.join(root, name)
            st = os.stat(p)
            digest = hashlib.sha256(open(p, "rb").read()).hexdigest() if name in files else "dir"
            out[os.path.relpath(p, folder)] = (digest, st.st_size, st.st_mtime_ns)
    return out


@pytest.fixture
def photos(tmp_path, monkeypatch):
    folder = tmp_path / "My Trip"
    (folder / "day 2").mkdir(parents=True)
    rng = np.random.default_rng(0)
    for i, rel in enumerate(["a.jpg", "b.JPG", "day 2/c.jpeg", "day 2/d.png"]):
        px = rng.integers(0, 255, (60 + i, 90, 3), dtype=np.uint8)
        Image.fromarray(px).save(folder / rel)
    (folder / "notes.txt").write_text("not a photo")

    out = tmp_path / "outputs"
    for name, value in {
        "OUTPUTS": out,
        "RUNS": out / "runs",
        "RESULTS_TXT": out / "results.txt",
        "PREDICTIONS_CSV": out / "predictions.csv",
        "REVIEW": out / "doubtful",
        "THUMBS": out / "thumbs",
        "BIRD_FILTER_CSV": out / "bird_filter.csv",
        "EXCLUDED_TXT": out / "excluded.txt",
        "KEEP_ANYWAY_TXT": out / "keep_anyway.txt",
        "NOT_BIRDS_HTML": out / "not_birds.html",
        "REPORT_HTML": out / "report.html",
        "FOCUS_SPECIES": out / "focus_species.json",
    }.items():
        monkeypatch.setattr(paths, name, value)

    def fake_load(self):
        self.model, self.classes, self.model_name = None, ["a_b", "c_d"], "fake"
        self.device, self.img_size = "cpu", 32
        # always "review"
        self._score = lambda crops: (np.tile([0.3, 0.7], (len(crops), 1)), np.ones((len(crops), 2)))

    monkeypatch.setattr(Predictor, "_load_model", fake_load)
    monkeypatch.setattr(predict, "load_common_names", lambda: {})
    monkeypatch.setattr(
        detection, "detect_birds", lambda img, **kw: [((5.0, 5.0, 40.0, 40.0), 0.9)]
    )
    from birdclf.review import bird_filter

    scores = iter([0.9, 0.01, 0.8, 0.5])  # one photo scores as "no bird" and is excluded
    monkeypatch.setattr(bird_filter, "bird_score", lambda img, *a: next(scores))
    return folder


def test_no_command_deletes_changes_or_adds_photos(photos):
    from birdclf import batch
    from birdclf.review import bird_filter, report

    cfg = config.load(local=photos.parent / "none.toml")
    before = snapshot(photos)
    bird_filter.run(photos, cfg)
    batch.run(photos, cfg)
    report.run(cfg)
    predict.run(photos, cfg, limit=None)
    predict.run(photos / "day 2", cfg, limit=1)
    assert snapshot(photos) == before
    assert (paths.OUTPUTS / "predictions.csv").exists()  # the commands really did run
    assert (paths.REVIEW / "low_confidence").exists()  # doubtful frames are copies in outputs/
