import random

import pytest
from PIL import Image

pytest.importorskip("torch")

from birdclf.detection import square_box  # noqa: E402
from birdclf.training.augment import FieldAugment, _rotate_about, eval_crop  # noqa: E402

AUG = {
    "pad_range": [0.05, 0.4],
    "shift": 0.1,
    "rotate_deg": 10,
    "blur_p": 1.0,
    "downscale_p": 1.0,
    "downscale_min": 0.25,
    "jpeg_p": 1.0,
    "erase_p": 0.25,
}


def noisy_image(w=200, h=150, seed=0) -> Image.Image:
    rng = random.Random(seed)
    img = Image.new("RGB", (w, h))
    img.putdata(
        [(rng.randrange(256), rng.randrange(256), rng.randrange(256)) for _ in range(w * h)]
    )
    return img


def test_eval_crop_equals_square_box_crop():
    img, box = noisy_image(), (60.0, 40.0, 120.0, 100.0)
    expected = img.crop(square_box(box, img.size, 0.2)).resize((64, 64), Image.BICUBIC)
    assert eval_crop(img, box, True, 0.2, 64).tobytes() == expected.tobytes()


def test_eval_crop_without_bird_is_centered_square_of_shorter_side():
    img = noisy_image(200, 150)
    expected = img.crop((25, 0, 175, 150)).resize((64, 64), Image.BICUBIC)
    out = eval_crop(img, (0.0, 0.0, 10.0, 10.0), False, 0.2, 64)
    assert out.tobytes() == expected.tobytes()


def test_field_augment_is_deterministic_for_a_seed():
    img, box = noisy_image(), (60.0, 40.0, 120.0, 100.0)
    a = [FieldAugment(AUG, 48, seed=3)(img, box, True).tobytes() for _ in range(2)]
    assert a[0] == a[1]
    other = FieldAugment(AUG, 48, seed=4)(img, box, True).tobytes()
    assert other != a[0]


def test_field_augment_varies_between_calls():
    img, box = noisy_image(), (60.0, 40.0, 120.0, 100.0)
    aug = FieldAugment(AUG, 48, seed=1)
    assert aug(img, box, True).tobytes() != aug(img, box, True).tobytes()


@pytest.mark.parametrize(
    "box", [(0.0, 0.0, 1.0, 1.0), (199.0, 149.0, 200.0, 150.0), (0.0, 0.0, 200.0, 150.0)]
)
def test_field_augment_never_returns_a_degenerate_crop(box):
    img = noisy_image()
    aug = FieldAugment(AUG, 48, seed=0)
    for found in (True, False):
        for _ in range(20):
            out = aug(img, box, found)
            assert out.size == (48, 48) and out.mode == "RGB"
            assert max(out.getextrema()[0]) > 0  # not an all-black frame


def test_rotation_fills_corners_by_reflection_not_black():
    white = Image.new("RGB", (100, 100), (255, 255, 255))
    out = _rotate_about(white, 10, (50, 50))
    assert min(out.getextrema()[0]) >= 250
