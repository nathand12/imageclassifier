import os

import pytest
from PIL import Image

from birdclf import paths
from birdclf.training import detcheck as dc


def test_read_labels_maps_sheet_positions_to_ids(tmp_path):
    f = tmp_path / "labels.txt"
    f.write_text("# comment\nsheet_01: bnn pb u\n\nsheet_02: b n  # trailing note\n")
    labels = dc.read_labels(f)
    assert labels == {1: "b", 2: "n", 3: "n", 4: "p", 5: "b", 6: "u", 31: "b", 32: "n"}


def test_read_labels_rejects_bad_letters(tmp_path):
    f = tmp_path / "labels.txt"
    f.write_text("sheet_01: bxb\n")
    with pytest.raises(ValueError):
        dc.read_labels(f)


def test_judge_labels_boxes_and_counts_second_box_on_a_bird_as_duplicate():
    cands = [{"id": 1, "box": [0, 0, 100, 100]}, {"id": 2, "box": [300, 300, 340, 340]}]
    labels = {1: "b", 2: "n"}
    boxes = [(2, 2, 98, 101), (301, 299, 340, 341), (0, 0, 99, 99), (600, 600, 650, 650)]
    assert dc.judge(boxes, cands, labels) == ["b", "n", "p", "?"]


def test_select_photos_is_seeded_and_adds_samples(tmp_path, monkeypatch):
    ref, samples = tmp_path / "ref", tmp_path / "samples"
    for folder, n in ((ref, 10), (samples, 2)):
        folder.mkdir()
        for i in range(n):
            (folder / f"{folder.name}{i}.jpg").write_bytes(b"x")
    monkeypatch.setattr(paths, "SAMPLES", samples)
    cfg = {
        "detcheck": {"photos": 4, "seed": 0, "pick": "random"},
        "testset": {"reference_folders": [str(ref)]},
    }
    first = dc.select_photos(cfg)
    assert first == dc.select_photos(cfg)  # same sample every time
    assert len(first) == 6 and [p.parent for p in first[-2:]] == [samples, samples]


def test_tile_is_fixed_size_even_for_boxes_at_the_edge():
    img = Image.new("RGB", (400, 300), "gray")
    assert dc.tile(img, (380, 0, 400, 20), 123).size == (dc.TILE, dc.TILE)
    assert dc.tile(img, (0, 0, 400, 300), 1).size == (dc.TILE, dc.TILE)


def test_select_photos_oldest_uses_capture_date(tmp_path, monkeypatch):
    ref = tmp_path / "ref"
    ref.mkdir()
    stamps = {"a.jpg": "2026:10:01 10:00:00", "b.jpg": "2025:11:01 09:00:00", "c.jpg": None}
    for name, stamp in stamps.items():
        img, exif = Image.new("RGB", (8, 8)), Image.Exif()
        if stamp:
            exif[306] = stamp
        img.save(ref / name, exif=exif)
    os.utime(ref / "c.jpg", (1e9, 1e9))  # no EXIF date -> file time (2001) is used
    monkeypatch.setattr(paths, "SAMPLES", tmp_path / "none")
    (tmp_path / "none").mkdir()
    cfg = {"detcheck": {"photos": 2, "seed": 0}, "testset": {"reference_folders": [str(ref)]}}
    assert [p.name for p in dc.select_photos(cfg)] == ["c.jpg", "b.jpg"]


def test_bird_clusters_count_a_bird_boxed_twice_once():
    cands = [
        {"id": 1, "box": [0, 0, 100, 100]},
        {"id": 2, "box": [10, 10, 60, 60]},  # same bird, smaller box from another detector
        {"id": 3, "box": [300, 300, 340, 340]},
        {"id": 4, "box": [0, 0, 100, 100]},
    ]
    labels = {1: "b", 2: "b", 3: "b", 4: "n"}
    clusters = dc.bird_clusters(cands, labels)
    assert clusters[1] == clusters[2] != clusters[3] and 4 not in clusters
    # the second box on the same bird is a duplicate even though it matches another candidate
    assert dc.judge([(0, 0, 99, 99), (10, 10, 61, 60)], cands, labels, clusters) == ["b", "p"]


def test_summarize_counts_unknown_boxes_as_wrong():
    stats = [
        {"idx": 1, "kinds": "bn", "gt": 2, "found": 1, "unknown": []},
        {"idx": 2, "kinds": "?", "gt": 1, "found": 0, "unknown": [(0, 0, 1, 1)]},
        {"idx": 3, "kinds": "", "gt": 0, "found": 0, "unknown": []},
    ]
    s = dc.summarize(stats)
    assert s["precision"] == round(1 / 3, 4) and s["recall"] == round(1 / 3, 4)
    assert s["first_box_is_bird"] == 0.5 and s["photos_with_false_box"] == 2
