import json

import numpy as np
import pytest
from PIL import Image

from test_model import CLASSES, tiny_model, tiny_spec

torch = pytest.importorskip("torch")

from birdclf import config, detection, paths  # noqa: E402
from birdclf import model as model_mod  # noqa: E402
from birdclf.predict import Predictor  # noqa: E402
from birdclf.training import wise  # noqa: E402


@pytest.fixture
def setup(tmp_path, monkeypatch):
    """A tiny fine-tuned model and a 6-photo field test; odd-width photos have no bird."""
    monkeypatch.setattr(model_mod, "build_backbone", tiny_spec)
    monkeypatch.setattr(paths, "MODELS", tmp_path / "models")
    monkeypatch.setattr(paths, "BIRD_MODEL", tmp_path / "models" / "bird_model.pt")
    monkeypatch.setattr(paths, "OUTPUTS", tmp_path / "out")
    monkeypatch.setattr(paths, "FIELD_TEST", tmp_path / "field_test")
    monkeypatch.setattr(paths, "FIELD_HARD", tmp_path / "field_hard.txt")
    monkeypatch.setattr(wise, "CACHE", tmp_path / "cache")
    monkeypatch.setattr(wise, "SWEEP_JSON", tmp_path / "out" / "wise_sweep.json")
    (tmp_path / "out").mkdir()
    torch.manual_seed(0)
    tiny_model().save(paths.TRAINING_MODELS / "bird_model_uncalibrated.pt")

    rng = np.random.default_rng(0)
    rels = []
    for species in ("a_b", "c_d"):
        (paths.FIELD_TEST / species).mkdir(parents=True)
        for i, width in enumerate((40, 41, 40)):
            px = rng.integers(0, 255, (30, width, 3), dtype=np.uint8)
            Image.fromarray(px).save(paths.FIELD_TEST / species / f"{i}.png")
            rels.append(f"{species}/{i}.png")
    paths.FIELD_HARD.write_text("\n".join(rels[:3]))

    def fake_detect(img, **_):
        return [] if img.width % 2 else [((5.0, 4.0, 30.0, 26.0), 0.9)]

    monkeypatch.setattr(detection, "detect_birds", fake_detect)
    cfg = config.load(local=tmp_path / "none.toml")
    cfg["wise"].update(workers=0, batch=4, alphas=[0.5])
    return cfg


def test_blend_state_interpolates_floats_and_keeps_the_ends_exact():
    ft = {"w": torch.tensor([2.0, 4.0]), "n": torch.tensor([7])}
    zs = {"w": torch.tensor([0.0, 0.0]), "n": torch.tensor([1])}
    assert wise.blend_state(ft, zs, 1.0) is ft and wise.blend_state(ft, zs, 0.0) is zs
    mid = wise.blend_state(ft, zs, 0.25)
    assert torch.allclose(mid["w"], torch.tensor([0.5, 1.0])) and mid["n"].item() == 7


def test_choose_prefers_the_larger_alpha_on_a_tie():
    def r(top1, hard):
        return {"tune": {"field_test": {"top1": top1}, "field_hard": {"acc@80": hard}}}

    assert wise.choose({0.5: r(0.8, 0.7), 0.7: r(0.8, 0.7), 1.0: r(0.79, 0.7)}) == 0.7
    assert wise.choose({0.5: r(0.8, 0.7), 1.0: r(0.81, 0.7)}) == 1.0


def test_cached_scores_match_predict_proba_exactly(setup):
    cfg = {**setup, "predict": {**setup["predict"], "model": "bird_model_uncalibrated.pt"}}
    predictor = Predictor(cfg)
    files, y, hard = wise._items(predictor.classes)
    assert len(files) == 6 and hard.sum() == 3
    cache = wise.build_cache(cfg, predictor, files, workers=0)
    assert list(cache["n_crops"]) == [2, 1, 2] * 2 and list(cache["mirror"]) == [1, 0, 1] * 2
    probs = wise.score(predictor.model, cache, batch=4)
    for p, f in zip(probs, files, strict=True):
        expected, _ = predictor.predict_proba(Image.open(f).convert("RGB"))
        assert np.allclose(p, expected, atol=1e-5)

    cache["crops"][:] = 0  # a second build must reuse the cache, not redo it
    again = wise.build_cache(cfg, predictor, files, workers=0)
    assert not np.asarray(again["crops"]).any()


def test_run_sweeps_saves_the_chosen_blend_and_resumes(setup, monkeypatch, capsys):
    monkeypatch.setattr(wise, "pretrained_model", lambda name, classes: tiny_model())
    out = wise.run(setup)
    assert sorted(out["results"]) == [0.0, 0.5, 1.0]
    data = json.loads(wise.SWEEP_JSON.read_text())
    assert data["chosen"] == out["chosen"] and set(data["alphas"]) == {"0.0", "0.5", "1.0"}
    for half in ("tune", "test", "all"):
        assert data["alphas"]["1.0"][half]["field_test"]["num_images"] in (3, 6)
    assert (paths.TRAINING_MODELS / "bird_model_wise.pt").exists() == (out["chosen"] < 1)

    capsys.readouterr()
    wise.run(setup)  # finished blends are not scored again
    assert capsys.readouterr().out.count("already scored") == 3
    assert CLASSES == tiny_model().classes
