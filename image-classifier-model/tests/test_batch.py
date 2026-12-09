import csv

import numpy as np
import pytest
from PIL import Image

from birdclf import batch, labels, paths


class FakePredictor:
    def __init__(self, cfg):
        pass

    def predict_all(self, img, k=None):
        def bird(i, p, found=True):
            return {
                "box": (0, 0, 1, 1),
                "det_conf": 0.8 if found else 0.0,
                "found": found,
                "probs": np.array([p, 1 - p]),
                "top": [("Aa_a", p), ("Bb_b", 1 - p)],
            }

        return [bird(0, 0.9), bird(1, 0.3)]


@pytest.fixture
def env(tmp_path, monkeypatch):
    out = tmp_path / "outputs"
    for name, value in {
        "OUTPUTS": out,
        "PREDICTIONS_CSV": out / "predictions.csv",
        "EXCLUDED_TXT": out / "excluded.txt",
        "REVIEW": out / "review",
        "FOCUS_SPECIES": out / "focus_species.json",
    }.items():
        monkeypatch.setattr(paths, name, value)
    monkeypatch.setattr(batch, "Predictor", FakePredictor)
    monkeypatch.setattr(labels, "load_common_names", lambda: {})
    photos = tmp_path / "photos"
    photos.mkdir()
    Image.new("RGB", (40, 30)).save(photos / "one.jpg")
    Image.new("RGB", (40, 30)).save(photos / "two.jpg")
    cfg = {"predict": {"low_conf": 0.5}, "video": {"frame_every_sec": 2, "max_frames": 5}}
    return photos, cfg


def read_rows():
    with open(paths.PREDICTIONS_CSV, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def test_one_row_per_bird(env):
    photos, cfg = env
    batch.run(photos, cfg)
    rows = read_rows()
    assert len(rows) == 4
    assert list(rows[0]) == batch.FIELDS
    one = [r for r in rows if r["file"].endswith("one.jpg")]
    assert [r["bird_idx"] for r in one] == ["0", "1"]
    assert [r["det_conf"] for r in one] == ["0.8", "0.8"]
    assert [r["p1"] for r in one] == ["0.9", "0.3"]
    # only the second bird is below low_conf: its row carries the review id of the saved frame
    assert one[0]["review_id"] == "" and one[1]["review_id"] != ""
    assert len(list((paths.REVIEW / "low_confidence").glob("*.jpg"))) == 2  # one per photo


def test_rerun_is_resumable(env):
    photos, cfg = env
    batch.run(photos, cfg)
    batch.run(photos, cfg)
    assert len(read_rows()) == 4


def test_old_header_is_migrated(env, capsys):
    photos, cfg = env
    paths.OUTPUTS.mkdir()
    old = "file,time_sec,bird_found,top1,p1,top2,p2,top3,p3,review_id\n"
    paths.PREDICTIONS_CSV.write_text(old + f"{photos / 'one.jpg'},0.0,1,Aa_a,0.9,B,0.1,C,0,\n")
    batch.run(photos, cfg)
    backup = paths.OUTPUTS / "predictions_v1.csv"
    assert backup.read_text().startswith("file,time_sec,bird_found")
    assert "predictions_v1.csv" in capsys.readouterr().out
    rows = read_rows()
    assert len(rows) == 4  # one.jpg was not considered done under the old file
    assert list(rows[0]) == batch.FIELDS
