from PIL import Image

from birdclf import imaging


def _img(path, size=(64, 32)):
    Image.new("RGB", size, (200, 30, 30)).save(path)
    return path


def test_find_files_filters_and_sorts(tmp_path):
    _img(tmp_path / "b.JPG")
    _img(tmp_path / "a.png")
    (tmp_path / "notes.txt").write_text("x")
    (tmp_path / "sub").mkdir()
    _img(tmp_path / "sub" / "c.jpeg")

    names = [p.name for p in imaging.find_files(tmp_path)]
    assert names == ["a.png", "b.JPG", "c.jpeg"]
    assert [p.name for p in imaging.find_files(tmp_path, recursive=False)] == ["a.png", "b.JPG"]


def test_load_image_applies_exif_rotation(tmp_path):
    img = Image.new("RGB", (64, 32))
    exif = img.getexif()
    exif[0x0112] = 6  # orientation: rotate 90 degrees
    img.save(tmp_path / "rot.jpg", exif=exif)
    assert imaging.load_image(tmp_path / "rot.jpg").size == (32, 64)


def test_photo_yields_single_frame(tmp_path):
    frames = list(imaging.frames(_img(tmp_path / "a.png")))
    assert len(frames) == 1 and frames[0][0] == 0.0


def test_thumbnails_are_cached(tmp_path):
    src = _img(tmp_path / "big.jpg", (1000, 500))
    name = imaging.ensure_thumb(src, tmp_path / "thumbs", size=100)
    assert name == imaging.thumb_name(src)
    with Image.open(tmp_path / "thumbs" / name) as t:
        assert max(t.size) == 100
    assert imaging.ensure_thumb(src, tmp_path / "thumbs") == name
