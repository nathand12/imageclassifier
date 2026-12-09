import json

import numpy as np

from birdclf import paths
from birdclf.classifier import LinearHead
from birdclf.training import bakeoff, train


def test_obs_id_parsing():
    assert bakeoff.obs_id("412479456_758994725") == 412479456
    assert bakeoff.obs_id("garbage") is None
    assert bakeoff.obs_id("x_123") is None


def test_post_cutoff_mask_is_inclusive_and_drops_unparseable():
    photos = ["67399999_1", "67400000_2", "412479456_3", "weird"]
    mask = bakeoff.post_cutoff_mask(photos, bakeoff.INAT2021_LAST_OBS_ID)
    assert mask.tolist() == [False, True, True, False]


def test_score_metrics_on_subset():
    scores = np.array([[3.0, 0.0], [0.0, 3.0], [3.0, 0.0]])
    y = np.array([0, 1, 1])  # last row is wrong
    late = np.array([True, True, False])
    assert bakeoff.score_metrics(scores, y)["top1"] == 2 / 3
    sub = bakeoff.score_metrics(scores[late], y[late])
    assert sub["top1"] == 1.0 and "acc@50" in sub and "top5" in sub


def test_cached_photos_prefers_sidecar_and_checks_legacy_alignment(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "EMBEDDINGS_ROOT", tmp_path)
    (tmp_path / "bb").mkdir()
    meta = tmp_path / "bb" / "val.json"
    meta.write_text(json.dumps({"images": 2, "photos": ["1_1", "2_2"]}))
    assert train.cached_photos("bb", "val", np.array(["a", "b"])) == ["1_1", "2_2"]
    assert train.cached_photos("bb", "val", np.array(["a"])) is None  # length mismatch

    # legacy cache: no stems stored, so crops.tsv must match the cached labels
    meta.write_text(json.dumps({"images": 2}))
    tsv = tmp_path / "crops.tsv"
    tsv.write_text(
        "split\tspecies\tphoto\tfile\tfound\tx1\ty1\tx2\ty2\tconf\n"
        "val\ta\t1_1\tf\t1\t0\t0\t1\t1\t0.9\nval\tb\t2_2\tf\t1\t0\t0\t1\t1\t0.9\n"
    )
    monkeypatch.setattr(paths, "CROPS_TSV", tsv)
    assert train.cached_photos("bb", "val", np.array(["a", "b"])) == ["1_1", "2_2"]
    assert train.cached_photos("bb", "val", np.array(["b", "a"])) is None


def test_known_mask():
    head = LinearHead.__new__(LinearHead)
    head.classes = ["a"]
    assert train.known_mask(head, np.array(["a", "z"])).tolist() == [True, False]


def test_markdown_table_shows_both_top1_and_marks_winner_column():
    ok = {
        "top1": 0.9,
        "top5": 0.97,
        "acc@50": 1.0,
        "img_size": 336,
        "embed_ms_per_image": 12.34,
        "val_post2021": {"top1": 0.8, "num_val": 120},
    }
    old = {"top1": 0.5, "img_size": 224}  # no post-2021 block
    table = bakeoff.markdown_table({"eva": ok, "old": old, "bad": {"error": "boom"}})
    lines = table.splitlines()
    assert "top1 post-2021 (n) *" in lines[0] and "top1 all" in lines[0]
    assert "0.800 (120)" in lines[2] and "0.900" in lines[2] and "12.3" in lines[2]
    assert "| old | - | 0.500 |" in lines[3]
    assert "failed" in lines[4]
    assert "winner is picked on post-2021" in table
