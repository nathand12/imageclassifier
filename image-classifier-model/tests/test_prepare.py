from PIL import Image

from birdclf import paths
from birdclf.training import prepare

CFG = {
    "detection": {"crop": {"imgsz": 640, "conf": 0.15, "pad": 0.2, "out_size": 336}},
    "prepare": {
        "context_pad": 0.5,
        "context_size": 100,
        "jpeg_quality": 90,
        "delete_originals": True,
    },
}


def test_to_context_offsets_and_scales():
    assert prepare.to_context((120, 220, 160, 260), (100, 200, 200, 300), 0.5) == (10, 10, 30, 30)


def test_to_context_clamps_to_crop_extent():
    assert prepare.to_context((90, 190, 250, 320), (100, 200, 200, 300), 1.0) == (0, 0, 100, 100)


def _patch(monkeypatch, tmp_path, dets):
    monkeypatch.setattr(paths, "CROPS", tmp_path / "crops")
    monkeypatch.setattr(paths, "CROPS_TSV", tmp_path / "crops" / "crops.tsv")
    monkeypatch.setattr(prepare, "detect_birds", lambda img, **_: dets)


def _species_dir(tmp_path, size=(400, 300), n=2):
    d = tmp_path / "raw" / "train" / "Genus_species"
    d.mkdir(parents=True)
    for i in range(n):
        Image.new("RGB", size, (30, 120, 60)).save(d / f"{i}_{i}0.jpg")
    return d


def test_prepare_species_with_detection(tmp_path, monkeypatch):
    _patch(monkeypatch, tmp_path, [((150, 100, 250, 200), 0.9)])
    d = _species_dir(tmp_path)
    assert prepare.prepare_species(d, "train", CFG) == 2
    assert not d.exists()  # originals (and the empty folder) are deleted

    rows = prepare.load_crop_rows()
    assert [r["photo"] for r in rows] == ["0_00", "1_10"]
    r = rows[0]
    assert r["file"] == "train/Genus_species/0_00.jpg" and r["found"] == 1
    assert r["conf"] == 0.9
    crop = Image.open(paths.CROPS / r["file"])
    assert crop.size == (100, 100)  # square 200 px context, downscaled to context_size
    assert (r["x1"], r["y1"], r["x2"], r["y2"]) == (25.0, 25.0, 75.0, 75.0)


def test_prepare_species_without_detection_keeps_full_image(tmp_path, monkeypatch):
    _patch(monkeypatch, tmp_path, [])
    d = _species_dir(tmp_path, size=(400, 300), n=1)
    assert prepare.prepare_species(d, "train", CFG) == 1
    (r,) = prepare.load_crop_rows("train")
    assert r["found"] == 0 and r["conf"] == 0.0
    assert Image.open(paths.CROPS / r["file"]).size == (100, 75)
    assert (r["x1"], r["y1"], r["x2"], r["y2"]) == (0.0, 0.0, 100.0, 75.0)


def test_small_images_are_never_upscaled(tmp_path, monkeypatch):
    _patch(monkeypatch, tmp_path, [])
    d = _species_dir(tmp_path, size=(60, 40), n=1)
    prepare.prepare_species(d, "train", CFG)
    (r,) = prepare.load_crop_rows()
    assert Image.open(paths.CROPS / r["file"]).size == (60, 40)


def test_prepare_is_resumable_and_keeps_originals_when_asked(tmp_path, monkeypatch):
    _patch(monkeypatch, tmp_path, [])
    cfg = {**CFG, "prepare": {**CFG["prepare"], "delete_originals": False}}
    d = _species_dir(tmp_path)
    assert prepare.prepare_species(d, "train", cfg) == 2
    assert prepare.prepare_species(d, "train", cfg) == 0  # already in crops.tsv
    assert len(prepare.load_crop_rows()) == 2 and len(list(d.iterdir())) == 2


def test_load_crop_rows_filters_by_split_and_handles_missing_file(tmp_path, monkeypatch):
    _patch(monkeypatch, tmp_path, [])
    assert prepare.load_crop_rows() == []
    for split in ("train", "val"):
        d = tmp_path / "raw" / split / "Genus_species"
        d.mkdir(parents=True)
        Image.new("RGB", (50, 50)).save(d / "1_10.jpg")
        prepare.prepare_species(d, split, CFG)
    assert len(prepare.load_crop_rows()) == 2
    assert [r["split"] for r in prepare.load_crop_rows("val")] == ["val"]
    assert paths.CROPS_TSV.read_text(encoding="utf-8").splitlines()[0].split("\t") == prepare.FIELDS
