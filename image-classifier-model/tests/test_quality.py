import numpy as np
from PIL import Image, ImageFilter

from birdclf.training import quality


def noise_image(size=300, seed=0) -> Image.Image:
    rng = np.random.default_rng(seed)
    return Image.fromarray(rng.integers(0, 255, (size, size, 3), dtype=np.uint8))


BOX = ((60.0, 60.0, 220.0, 220.0), 0.9)


def test_sharp_beats_blurred():
    sharp = noise_image()
    blurred = sharp.filter(ImageFilter.GaussianBlur(4))
    a = quality.image_features(sharp, [BOX])["sharpness"]
    b = quality.image_features(blurred, [BOX])["sharpness"]
    assert a > 10 * b


def test_sharpness_is_resolution_normalised():
    def pattern(size: int) -> Image.Image:
        x = np.linspace(0, 8 * np.pi, size)
        v = (np.sin(x)[None, :] * np.sin(x)[:, None] * 100 + 128).astype(np.uint8)
        return Image.fromarray(np.stack([v] * 3, -1))

    small = quality.image_features(pattern(400), [((100, 100, 300, 300), 0.9)])["sharpness"]
    big = quality.image_features(pattern(1600), [((400, 400, 1200, 1200), 0.9)])["sharpness"]
    assert 0.6 < small / big < 1.7


def test_backlit_has_negative_exposure():
    img = Image.new("RGB", (300, 300), (230, 230, 230))
    img.paste(Image.new("RGB", (100, 100), (30, 30, 30)), (100, 100))
    box = ((100.0, 100.0, 200.0, 200.0), 0.8)
    assert quality.image_features(img, [box])["exposure"] < -0.5

    lit = Image.new("RGB", (300, 300), (30, 30, 30))
    lit.paste(Image.new("RGB", (100, 100), (230, 230, 230)), (100, 100))
    assert quality.image_features(lit, [box])["exposure"] > 0.5


def test_edge_touch_and_box_frac():
    img = noise_image(200)
    centre = quality.image_features(img, [((50, 50, 150, 150), 0.7)])
    cut = quality.image_features(img, [((0, 50, 100, 150), 0.7)])
    assert centre["edge_touch"] == 0 and cut["edge_touch"] == 1
    assert centre["box_frac"] == 0.25
    assert centre["det_conf"] == 0.7


def test_no_detection_defaults():
    feats = quality.image_features(noise_image(200), [])
    assert feats["box_frac"] == feats["det_conf"] == feats["n_birds"] == 0
    assert feats["sharpness"] > 0
    assert set(feats) == set(quality.FEATURES)


def test_n_birds_counts_all_detections():
    feats = quality.image_features(noise_image(), [BOX, ((0, 0, 20, 20), 0.3)])
    assert feats["n_birds"] == 2 and feats["box_frac"] == (160 * 160) / (300 * 300)
