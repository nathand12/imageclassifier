"""Tests for the model service. They use the fake predictor: no GPU, no weights."""

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from birdclf.service.app import create_app
from birdclf.service.loader import ModelLoader
from birdclf.service.predictors import FakePredictor


def make_jpeg(width: int = 200, height: int = 100, orientation: int | None = None) -> bytes:
    """A small JPEG made in memory; `orientation` writes the EXIF "rotate me" note."""
    img = Image.new("RGB", (width, height), "green")
    exif = Image.Exif()
    if orientation:
        exif[0x0112] = orientation  # 0x0112 is the EXIF Orientation tag
    out = io.BytesIO()
    img.save(out, "JPEG", exif=exif)
    return out.getvalue()


def make_png(width: int = 50, height: int = 50) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (width, height), "blue").save(out, "PNG")
    return out.getvalue()


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(loader=ModelLoader.ready(FakePredictor())))


def post(client: TestClient, data: bytes, name: str = "bird.jpg"):
    return client.post("/classify", files={"image": (name, data, "image/jpeg")})


def test_health_ok(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {
        "status": "ok",
        "model": "fake",
        "model_version": "fake",
        "device": "none",
        "species_count": 3,
    }


def test_health_loading_and_not_loaded():
    client = TestClient(create_app(loader=ModelLoader()))  # still loading
    r = client.get("/health")
    assert (r.status_code, r.json()) == (503, {"status": "loading"})
    assert post(client, make_jpeg()).status_code == 503


def test_health_error():
    loader = ModelLoader()
    loader.status, loader.error = "error", "boom"
    r = TestClient(create_app(loader=loader)).get("/health")
    assert (r.status_code, r.json()) == (503, {"status": "error", "detail": "boom"})


def test_classify_one_bird(client):
    r = post(client, make_jpeg(200, 100))
    assert r.status_code == 200
    body = r.json()
    assert body["model_version"] == "fake"
    assert body["image"] == {"width": 200, "height": 100}
    assert len(body["birds"]) == 1
    bird = body["birds"][0]
    assert bird["top"][0] == {
        "label": "Turdus_migratorius",
        "common_name": "American Robin",
        "confidence": 0.94,
    }
    assert len(bird["top"]) == 5
    assert bird["needs_review"] is False
    box = bird["box"]
    assert 0 <= box["x1"] < box["x2"] <= 200 and 0 <= box["y1"] < box["y2"] <= 100


def test_classify_multi(client):
    birds = post(client, make_jpeg(), "my_multi_photo.jpg").json()["birds"]
    assert [b["top"][0]["label"] for b in birds] == [
        "Turdus_migratorius",
        "Cyanocitta_cristata",
        "Cardinalis_cardinalis",
    ]
    assert [b["needs_review"] for b in birds] == [False, True, False]


def test_classify_empty(client):
    r = post(client, make_jpeg(), "empty.jpg")
    assert r.status_code == 200
    assert r.json()["birds"] == []


def test_png_is_accepted(client):
    assert post(client, make_png(), "bird.png").status_code == 200


def test_text_file_is_415(client):
    r = post(client, b"hello, I am not an image", "bird.jpg")  # the name lies; the bytes decide
    assert r.status_code == 415


def test_too_big_is_413():
    small_limit = create_app(loader=ModelLoader.ready(FakePredictor()), max_upload_bytes=1000)
    client = TestClient(small_limit)
    assert post(client, make_jpeg(400, 400)).status_code == 413


def test_orientation_swaps_width_and_height(client):
    # Stored 200 wide x 100 tall, with the note "rotate 90 degrees" (orientation 6).
    body = post(client, make_jpeg(200, 100, orientation=6)).json()
    assert body["image"] == {"width": 100, "height": 200}
    box = body["birds"][0]["box"]
    assert box["x2"] <= 100 and box["y2"] <= 200


def test_health_reports_a_model_that_stopped_working():
    class Broken(FakePredictor):
        def check(self):
            raise RuntimeError("CUDA unknown error")

    r = TestClient(create_app(loader=ModelLoader.ready(Broken()))).get("/health")
    assert r.status_code == 503
    assert r.json()["status"] == "error" and "CUDA" in r.json()["detail"]


def test_place_reaches_the_predictor():
    class Spy(FakePredictor):
        def classify(self, img, filename, place=None):
            self.place = place
            return super().classify(img, filename, place)

    spy = Spy()
    client = TestClient(create_app(loader=ModelLoader.ready(spy)))
    files = {"image": ("a.jpg", make_jpeg(), "image/jpeg")}
    assert client.post("/classify", files=files, data={"lat": "43.7", "lon": "-79.4"}).is_success
    assert spy.place == (43.7, -79.4)
    files = {"image": ("a.jpg", make_jpeg(), "image/jpeg")}
    assert client.post("/classify", files=files, data={"lat": "95", "lon": "0"}).status_code == 422
