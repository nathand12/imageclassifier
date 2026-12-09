import json
import sys
import types

import numpy as np
import pytest
from PIL import Image

import birdclf.training
from birdclf import detection, paths
from birdclf.labels import pretty
from birdclf.training import evaluate
from birdclf.training.evaluate import (
    accuracy_at_coverage,
    confusion_pairs,
    fit_temperature,
    per_class_accuracy,
    threshold_for_accuracy,
    topk_accuracy,
)


def test_topk_accuracy():
    scores = np.array([[0.9, 0.1, 0.0], [0.2, 0.3, 0.5], [0.1, 0.6, 0.3]])
    y = np.array([0, 1, 2])
    acc = topk_accuracy(scores, y, ks=(1, 2))
    assert acc["top1"] == 1 / 3
    assert acc["top2"] == 1.0


def test_per_class_and_confusions():
    classes = ["a", "b"]
    true = np.array([0, 0, 0, 1, 1, 1])
    pred = np.array([0, 0, 1, 1, 1, 1])
    assert per_class_accuracy(pred, true, classes) == [(2 / 3, "a", 3), (1.0, "b", 3)]
    assert confusion_pairs(pred, true, classes) == [("a", "b", 1)]


def test_pretty_label():
    names = {"Turdus_migratorius": "American Robin"}
    assert pretty("Turdus_migratorius", names) == "American Robin (Turdus migratorius)"
    assert pretty("Corvus_corax", names) == "Corvus corax"


def test_accuracy_at_coverage():
    # confidences 0.9, 0.8, 0.7, 0.6; the two least confident predictions are wrong
    probs = np.array([[0.9, 0.1], [0.8, 0.2], [0.3, 0.7], [0.4, 0.6]])
    y = np.array([0, 0, 0, 0])
    acc = accuracy_at_coverage(probs, y, coverages=(0.5, 0.75, 1.0))
    assert acc == {"acc@50": 1.0, "acc@75": pytest.approx(2 / 3), "acc@100": 0.5}


def test_threshold_for_accuracy():
    probs = np.array([[0.95, 0.05], [0.9, 0.1], [0.8, 0.2], [0.3, 0.7], [0.45, 0.55]])
    y = np.array([0, 0, 0, 0, 0])  # the last two (conf 0.7, 0.55) are wrong
    threshold, coverage = threshold_for_accuracy(probs, y, target=1.0)
    assert threshold == 0.8 and coverage == pytest.approx(3 / 5)
    # every prediction is wrong => nothing can be accepted
    assert threshold_for_accuracy(probs, np.ones(5, dtype=int), 0.9) == (pytest.approx(1.0), 0.0)
    assert threshold_for_accuracy(probs, np.ones(5, dtype=int), 0.9)[0] > 1.0


def test_threshold_treats_ties_together():
    probs = np.array([[0.9, 0.1]] * 4)
    y = np.array([0, 0, 1, 1])  # same confidence: accepting any means accepting all (50% accurate)
    assert threshold_for_accuracy(probs, y, 0.97)[1] == 0.0


def test_fit_temperature_recovers_overconfidence():
    rng = np.random.default_rng(0)
    logits = rng.normal(0, 1.5, (6000, 6))
    p = np.exp(logits) / np.exp(logits).sum(1, keepdims=True)
    y = np.array([rng.choice(6, p=row) for row in p])
    assert fit_temperature(logits * 3, y) == pytest.approx(3.0, rel=0.15)
    assert fit_temperature(logits, y) == pytest.approx(1.0, rel=0.15)
    assert fit_temperature(logits / 2, y) == pytest.approx(0.5, rel=0.15)


# --- evaluate_set with a fake Predictor ---------------------------------------------------

CLASSES = ["Aus_one", "Bus_two", "Cus_three"]
COLORS = {"Aus_one": (200, 20, 20), "Bus_two": (20, 200, 20), "Cus_three": (20, 20, 200)}


class FakePredictor:
    classes = CLASSES
    model_name = "fake-model"

    @staticmethod
    def _probs(img) -> np.ndarray:
        r, g, b = img.convert("RGB").resize((1, 1)).getpixel((0, 0))
        p = np.full(3, 0.1)
        p[int(np.argmax([r, g, b]))] = 0.8
        return p

    def predict_proba(self, img):
        return self._probs(img), img.width > 20

    def classify_crops(self, crops):
        return np.array([self._probs(c) for c in crops])


def save_image(path, species, size=(40, 30)):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", size, COLORS[species]).save(path)


@pytest.fixture
def out(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "METRICS_JSON", tmp_path / "metrics.json")
    monkeypatch.setattr(paths, "FIELD_TEST", tmp_path / "field_test")
    monkeypatch.setattr(paths, "FIELD_HARD", tmp_path / "field_hard.txt")
    monkeypatch.setattr(paths, "CROPS", tmp_path / "crops")
    return tmp_path


CFG = {"detection": {"crop": {"pad": 0.2, "out_size": 16}}, "model": {"backbone": "b"}}


def make_field(n_per_species=4):
    rels = []
    for sp in CLASSES:
        for i in range(n_per_species):
            save_image(paths.FIELD_TEST / sp / f"{i}.jpg", sp)
            rels.append(f"{sp}/{i}.jpg")
    # one wrong-looking image: an Aus_one folder photo that looks like Bus_two
    save_image(paths.FIELD_TEST / "Aus_one" / "odd.jpg", "Bus_two")
    rels.append("Aus_one/odd.jpg")
    return rels


def test_evaluate_set_field_test_and_merge(out):
    make_field()
    m = evaluate.evaluate_set(CFG, "field_test", FakePredictor())
    assert m["num_images"] == 13
    assert m["top1"] == pytest.approx(12 / 13)
    assert m["found_rate"] == 1.0
    assert m["confusions"] == [{"true": "Aus_one", "predicted": "Bus_two", "count": 1}]
    assert {"acc@50", "acc@100", "threshold_at_97", "coverage_at_97", "weakest_species"} <= set(m)

    paths.FIELD_HARD.write_text("Aus_one/odd.jpg\nBus_two/0.jpg\n")
    hard = evaluate.evaluate_set(CFG, "field_hard", FakePredictor())
    assert hard["num_images"] == 2 and hard["top1"] == 0.5

    saved = json.loads(paths.METRICS_JSON.read_text())
    assert saved["model"] == "fake-model"
    assert set(saved["sets"]) == {"field_test", "field_hard"}


def test_save_metrics_drops_sets_of_another_model(out):
    evaluate.save_metrics("m1", "val", {"top1": 1.0})
    evaluate.save_metrics("m1", "cub", {"top1": 0.5})
    assert set(json.loads(paths.METRICS_JSON.read_text())["sets"]) == {"val", "cub"}
    evaluate.save_metrics("m2", "val", {"top1": 0.9})
    saved = json.loads(paths.METRICS_JSON.read_text())
    assert saved["model"] == "m2" and set(saved["sets"]) == {"val"}


def test_evaluate_set_val_uses_context_crops(out, monkeypatch):
    rows = []
    for i, sp in enumerate(CLASSES + ["Aus_one"]):
        save_image(paths.CROPS / "val" / sp / f"{i}.jpg", sp, (64, 64))
        box = dict(x1=8.0, y1=8.0, x2=56.0, y2=56.0, conf=0.9)
        rows.append(
            dict(split="val", species=sp, photo=str(i), file=f"val/{sp}/{i}.jpg", found=int(i != 3))
            | box
        )
    rows.append(
        dict(rows[0], species="Not_modelled", file="val/none.jpg")
    )  # unknown class: skipped

    prepare = types.ModuleType("birdclf.training.prepare")
    prepare.load_crop_rows = lambda split=None: rows
    augment = types.ModuleType("birdclf.training.augment")
    augment.eval_crop = lambda img, box, found, pad, out_size: img.resize((out_size, out_size))
    for name, mod, parent in (("birdclf.training.prepare", prepare, birdclf.training),
                              ("birdclf.training.augment", augment, birdclf.training)):  # fmt: skip
        monkeypatch.setitem(sys.modules, name, mod)
        monkeypatch.setattr(parent, name.rsplit(".", 1)[1], mod, raising=False)

    m = evaluate.evaluate_set(CFG, "val", FakePredictor())
    assert m["num_images"] == 4 and m["top1"] == 1.0
    assert m["found_rate"] == 0.75
    assert m["temperature"] > 0


def test_evaluate_set_cub_adds_detector_metrics(out, monkeypatch):
    from birdclf.training import test_sets

    items = []
    for i, sp in enumerate(CLASSES):
        p = out / "cub" / f"{i}.jpg"
        save_image(p, sp, (100, 100))
        items.append((p, sp, (0.0, 0.0, 50.0, 60.0)))
    monkeypatch.setattr(test_sets, "load_cub", lambda classes: items)
    # first image: detector box matches; second: overlaps below 0.5; third: nothing found
    results = iter([[((0, 0, 50, 50), 0.9)], [((40, 40, 100, 100), 0.9)], []])
    monkeypatch.setattr(detection, "detect_birds", lambda img, **kw: next(results))

    m = evaluate.evaluate_set(CFG, "cub", FakePredictor())
    assert m["top1"] == 1.0
    assert m["detector_recall_iou50"] == pytest.approx(1 / 3)
    assert m["detector_mean_iou"] == pytest.approx((2500 / 3000 + 200 / 6400) / 3, rel=1e-6)


def test_evaluate_set_rejects_unknown_set(out):
    with pytest.raises(SystemExit):
        evaluate.evaluate_set(CFG, "nope", FakePredictor())


def test_evaluate_embeddings():
    torch = pytest.importorskip("torch")

    class Head:
        classes = ["a", "b"]

        def logits(self, feats):
            return feats @ torch.tensor([[3.0, 0.0], [0.0, 3.0]])

    X = np.array([[1.0, 0.0], [0.0, 1.0], [1.0, 0.2], [0.1, 1.0]], dtype=np.float32)
    m = evaluate.evaluate_embeddings(Head(), X, ["a", "b", "b", "zzz"])  # zzz: unknown, dropped
    assert m["num_val_images"] == 3
    assert m["top1"] == pytest.approx(2 / 3)
    assert "acc@50" in m and "temperature" in m
