"""A photo that repeats the one before does not go through the model again."""

import io
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageFilter

from birdclf.service.app import create_app
from birdclf.service.loader import ModelLoader
from birdclf.service.predictors import FakePredictor

SIZE = (1200, 800)
BIRD = (360, 160, 660, 480)  # where the fake predictor finds its one bird


def texture(seed: int, size: tuple[int, int]) -> Image.Image:
    noise = np.random.default_rng(seed).integers(0, 255, (size[1] // 20, size[0] // 20), np.uint8)
    return Image.fromarray(noise).resize(size).filter(ImageFilter.GaussianBlur(3)).convert("RGB")


def jpeg(shift: int = 0, bird: int = 1) -> bytes:
    img = texture(0, SIZE)
    img.paste(texture(bird, (300, 320)), (BIRD[0] + shift, BIRD[1]))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=90)
    return out.getvalue()


class Counting(FakePredictor):
    def __init__(self):
        self.seen, self.running, self.most, self.lock = [], 0, 0, threading.Lock()

    def classify(self, img, filename, place=None):
        with self.lock:
            self.seen.append(filename)
            self.running += 1
            self.most = max(self.most, self.running)
        time.sleep(0.05)
        with self.lock:
            self.running -= 1
        return super().classify(img, filename, place)


@pytest.fixture
def model():
    return Counting()


@pytest.fixture
def ask(model):
    client = TestClient(create_app(loader=ModelLoader.ready(model)))

    def ask(name, data, taken=100.0, series="ann/X-S20"):
        form = {} if series is None else {"series": series, "taken": taken}
        r = client.post("/classify", files={"image": (name, data, "image/jpeg")}, data=form)
        assert r.status_code == 200
        return r.json()

    return ask


def test_a_repeated_picture_gets_the_same_answer_with_the_box_moved(ask, model):
    first = ask("a.jpg", jpeg())
    again = ask("b.jpg", jpeg(shift=40), taken=103)
    assert model.seen == ["a.jpg"]
    assert (first["repeated"], again["repeated"]) == (False, True)
    assert again["birds"][0]["top"] == first["birds"][0]["top"]
    old, new = first["birds"][0]["box"], again["birds"][0]["box"]
    assert abs(new["x1"] - old["x1"] - 40) <= 4 and abs(new["y1"] - old["y1"]) <= 4


@pytest.mark.parametrize(
    "change",
    [
        {"data": jpeg(bird=2)},  # another bird at the same spot
        {"taken": 111.0},
        {"series": "bob/X-S20"},
        {"series": None},
    ],
)
def test_anything_else_goes_through_the_model(ask, model, change):
    ask("a.jpg", jpeg())
    assert not ask("b.jpg", **{"data": jpeg(), "taken": 101.0, **change})["repeated"]
    assert model.seen == ["a.jpg", "b.jpg"]


def test_photos_with_an_unsure_bird_or_none_are_not_repeated(ask, model):
    for name in ("multi.jpg", "multi2.jpg", "empty.jpg", "empty2.jpg"):
        ask(name, jpeg())
    assert len(model.seen) == 4


def test_a_repeated_answer_is_not_repeated_again(ask, model):
    ask("a.jpg", jpeg(), taken=100)
    ask("b.jpg", jpeg(), taken=109)
    assert not ask("c.jpg", jpeg(), taken=118)["repeated"]  # near b only


def test_frames_of_a_burst_wait_for_each_other_and_other_photos_do_not(ask, model):
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(lambda i: ask(f"{i}.jpg", jpeg()), range(4)))
    assert len(model.seen) == 1 and sum(a["repeated"] for a in answers) == 3
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda i: ask(f"{i}.jpg", jpeg(), taken=1000 * i), range(1, 5)))
    assert model.most > 1
