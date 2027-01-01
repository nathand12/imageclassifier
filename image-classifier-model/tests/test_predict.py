import numpy as np
import pytest
from PIL import Image

from birdclf import detection, predict
from birdclf.predict import Predictor

CFG = {
    "predict": {
        "use_crop": True,
        "low_conf": 0.5,
        "top_k": 2,
        "tta": True,
        "tta_pads": [0.1, 0.25],
        "max_birds": 2,
    },
    "detection": {"crop": {"imgsz": 640, "conf": 0.15, "pad": 0.2, "out_size": 336}},
}
BOXES = [
    ((10.0, 10.0, 50.0, 50.0), 0.9),
    ((60.0, 20.0, 90.0, 50.0), 0.7),
    ((0.0, 0.0, 9.0, 9.0), 0.3),
]


def photo() -> Image.Image:
    """Left half white, right half black, so a horizontal flip is detectable."""
    img = Image.new("RGB", (100, 60), "black")
    img.paste("white", (0, 0, 50, 60))
    return img


class Scorer:
    """Fake classifier: class 0 if the crop's left half is brighter, else class 1."""

    def __init__(self):
        self.batches = []

    def __call__(self, crops):
        self.batches.append(len(crops))
        out = []
        for c in crops:
            a = np.asarray(c.convert("L"), dtype=float)
            half = a.shape[1] // 2
            out.append([1.0, 0.0] if a[:, :half].mean() > a[:, half:].mean() else [0.0, 1.0])
        return np.array(out), np.array(out) * 3  # the features need not have length 1


@pytest.fixture
def make(monkeypatch):
    def factory(cfg=None, dets=BOXES, use_crop=None):
        scorer = Scorer()

        def fake_load(self):
            self.model, self.classes, self.model_name = None, ["a", "b"], "fake"
            self.device, self.img_size, self._score = "cpu", 64, scorer

        monkeypatch.setattr(Predictor, "_load_model", fake_load)
        monkeypatch.setattr(predict, "load_common_names", lambda: {})
        calls = {"detect": 0, "crops": []}

        def fake_detect(img, **kw):
            calls["detect"] += 1
            return list(dets)

        real_crop = detection.crop_box

        def spy_crop(img, box, pad, out_size):
            calls["crops"].append((box, pad, out_size))
            return real_crop(img, box, pad, out_size)

        monkeypatch.setattr(detection, "detect_birds", fake_detect)
        monkeypatch.setattr(detection, "crop_box", spy_crop)
        return Predictor(cfg or CFG, use_crop), scorer, calls

    return factory


def test_tta_crops_pads_and_flips_are_averaged(make):
    predictor, scorer, calls = make()
    birds = predictor.predict_all(photo())
    assert len(birds) == 2
    assert scorer.batches == [4, 4]  # 2 pads + their flips, per bird
    assert [pad for _, pad, _ in calls["crops"][:2]] == [0.1, 0.25]
    assert all(size == 64 for _, _, size in calls["crops"])  # model size, not the config's 336
    np.testing.assert_allclose(birds[0]["probs"], [0.5, 0.5])  # flips cancel the left/right cue


def test_without_tta_single_crop_at_configured_pad(make):
    cfg = {**CFG, "predict": {**CFG["predict"], "tta": False}}
    predictor, scorer, calls = make(cfg)
    birds = predictor.predict_all(photo())
    assert scorer.batches == [1, 1]
    assert {pad for _, pad, _ in calls["crops"]} == {0.2}
    assert birds[0]["top"][0][0] in {"a", "b"} and len(birds[0]["top"]) == 2


def test_multi_bird_order_and_max_birds(make):
    predictor, _, _ = make()
    birds = predictor.predict_all(photo())
    assert [b["box"] for b in birds] == [BOXES[0][0], BOXES[1][0]]  # third box dropped
    assert [b["det_conf"] for b in birds] == [0.9, 0.7]
    assert all(b["found"] for b in birds)


def test_no_bird_falls_back_to_full_frame(make):
    predictor, scorer, calls = make(dets=[])
    birds = predictor.predict_all(photo())
    assert len(birds) == 1 and birds[0]["found"] is False and birds[0]["det_conf"] == 0.0
    assert scorer.batches == [1]
    assert calls["crops"] == [((0.0, 0.0, 100.0, 60.0), 0.0, 64)]


def test_use_crop_false_skips_detection(make):
    predictor, _, calls = make(use_crop=False)
    birds = predictor.predict_all(photo())
    assert calls["detect"] == 0
    assert len(birds) == 1 and not birds[0]["found"]


def test_predict_proba_scores_only_the_top_bird(make):
    predictor, scorer, _ = make()
    probs, found = predictor.predict_proba(photo())
    assert probs.shape == (2,) and found is True
    assert scorer.batches == [4]
    top, found = predictor.predict(photo(), k=1)
    assert found and len(top) == 1


def test_classify_crops_batches_and_handles_empty(make):
    predictor, scorer, _ = make()
    crops = [Image.new("RGB", (8, 8)) for _ in range(predict.BATCH + 3)]
    assert predictor.classify_crops(crops).shape == (predict.BATCH + 3, 2)
    assert scorer.batches == [predict.BATCH, 3]
    assert predictor.classify_crops([]).shape == (0, 2)


def test_a_found_bird_has_a_fingerprint_of_length_one(make):
    predictor, scorer, _ = make()
    first, second = predictor.predict_all(photo())
    assert first["fingerprint"].dtype == np.float32
    assert np.linalg.norm(first["fingerprint"]) == pytest.approx(1)
    assert scorer.batches == [4, 4]  # no extra pass through the model
    np.testing.assert_allclose(predictor.fingerprint(photo(), first["box"]), first["fingerprint"])


class FakeCheck:
    def __init__(self, probs):
        self.probs, self.asked = probs, []

    def bird_prob(self, img, boxes):
        self.asked.append(len(boxes))
        return self.probs[: len(boxes)]


def test_not_bird_check_marks_rejected_boxes_last(make, monkeypatch):
    from birdclf import nobird

    cfg = {**CFG, "predict": {**CFG["predict"], "low_conf": 1.01}}  # every box is doubtful
    check = FakeCheck([0.1, 0.9])
    monkeypatch.setattr(nobird, "get_check", lambda: check)
    monkeypatch.setattr(nobird, "is_not_bird", lambda conf, p, low: p < 0.5)
    predictor, _, _ = make(cfg)
    birds = predictor.predict_all(photo())
    assert check.asked == [2]
    assert [b.get("not_bird", False) for b in birds] == [False, True]  # the real bird comes first
    assert birds[0]["box"] == BOXES[1][0] and birds[1]["bird_prob"] == 0.1


def test_photo_with_only_rejected_boxes_counts_as_no_bird(make, monkeypatch):
    from birdclf import nobird

    cfg = {**CFG, "predict": {**CFG["predict"], "low_conf": 1.01}}
    monkeypatch.setattr(nobird, "get_check", lambda: FakeCheck([0.1, 0.2]))
    monkeypatch.setattr(nobird, "is_not_bird", lambda conf, p, low: True)
    predictor, _, _ = make(cfg)
    birds = predictor.predict_all(photo())
    assert not birds[0]["found"] and not birds[0].get("not_bird")  # whole-frame "no bird" entry
    assert [b["not_bird"] for b in birds[1:]] == [True, True]


def test_confident_birds_are_never_checked(make, monkeypatch):
    from birdclf import nobird

    cfg = {**CFG, "predict": {**CFG["predict"], "low_conf": 0.4}}  # 0.5 guesses are confident
    monkeypatch.setattr(nobird, "get_check", lambda: pytest.fail("confident boxes were checked"))
    predictor, _, _ = make(cfg)
    assert not any(b.get("not_bird") for b in predictor.predict_all(photo()))


def second_look_cfg(low_conf):
    return {**CFG, "predict": {**CFG["predict"], "low_conf": low_conf, "second_look": True}}


def test_second_look_keeps_a_confident_bird_and_maps_its_box_back(make, monkeypatch):
    predictor, _, _ = make(second_look_cfg(0.4))
    answers = iter([[], [((10.0, 5.0, 30.0, 25.0), 0.2)]])  # nothing, then found when mirrored
    monkeypatch.setattr(detection, "detect_birds", lambda img, **kw: next(answers))
    [bird] = predictor.predict_all(photo())  # the photo is 100 wide
    assert bird["found"] and bird["box"] == (70.0, 5.0, 90.0, 25.0)


def test_second_look_drops_an_unsure_bird(make, monkeypatch):
    predictor, _, _ = make(second_look_cfg(1.01))  # nothing is ever sure enough
    answers = iter([[]] + [[((10.0, 5.0, 30.0, 25.0), 0.2)]] * 3)
    monkeypatch.setattr(detection, "detect_birds", lambda img, **kw: next(answers))
    [entry] = predictor.predict_all(photo())
    assert not entry["found"]
