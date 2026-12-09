import importlib

import pytest

from birdclf import cli, config, paths


@pytest.fixture
def calls(monkeypatch):
    log = []
    monkeypatch.setattr(config, "load", lambda: {"photo_folder": None})

    def patch(module, name, label=None):
        mod = importlib.import_module(module)
        monkeypatch.setattr(mod, name, lambda *a, **kw: log.append((label or name, a, kw)))

    patch("birdclf.setup_models", "run", "setup")
    patch("birdclf.training.fetch", "run", "fetch")
    patch("birdclf.training.prepare", "run", "prepare")
    patch("birdclf.training.test_sets", "build", "build-testset")
    patch("birdclf.training.check", "run", "check")
    patch("birdclf.training.bakeoff", "run", "bakeoff")
    patch("birdclf.training.finetune", "run", "finetune")
    patch("birdclf.training.train", "run", "probe")
    patch("birdclf.predict", "run", "predict")
    patch("birdclf.review.report", "run", "report")
    return log


@pytest.mark.parametrize(
    "argv, expected",
    [
        (["setup"], ("setup", (), {})),
        (["fetch", "--focus", "--limit", "3"], ("fetch", (), {"focus": True, "limit": 3})),
        (["prepare"], ("prepare", (), {})),
        (["build-testset", "--limit", "5"], ("build-testset", (), {"limit": 5})),
        (["check", "--remove-small"], ("check", (), {"remove_small": True})),
        (["bakeoff"], ("bakeoff", (), {})),
        (
            ["train", "--epochs", "2", "--max-steps", "4"],
            ("finetune", (), {"epochs": 2, "max_steps": 4}),
        ),
        (
            ["train", "--mode", "probe", "--reembed"],
            ("probe", (), {"reembed": True, "epochs": None, "mode": "probe"}),
        ),
        (["predict", "pics", "-k", "3"], ("predict", (), {"k": 3, "report": True, "limit": None})),
        (
            ["predict", "--no-report", "--limit", "5"],
            ("predict", (), {"k": None, "report": False, "limit": 5}),
        ),
        (["report"], ("report", (), {})),
    ],
)
def test_dispatch(calls, argv, expected):
    cli.main(argv)
    assert len(calls) == 1
    label, args, kwargs = calls[0]
    assert (label, kwargs) == (expected[0], expected[2])


def test_predict_passes_folder(calls):
    cli.main(["predict", "pics"])
    assert calls[0][1][0] == "pics"


def test_evaluate_options(monkeypatch):
    seen = []
    monkeypatch.setattr(config, "load", lambda: {})
    monkeypatch.setattr(cli, "run_evaluate", lambda cfg, *a: seen.append(a))
    cli.main(["evaluate"])
    cli.main(["evaluate", "--set", "field_hard", "--calibrate"])
    cli.main(["evaluate", "--model", "probe_x.pt", "--skip-done"])
    assert seen == [
        ("all", False, None, False),
        ("field_hard", True, None, False),
        ("all", False, "probe_x.pt", True),
    ]


def test_workflow_commands_use_folder(monkeypatch, tmp_path):
    seen = []
    monkeypatch.setattr(config, "load", lambda: {})
    for module, label in [("birdclf.review.bird_filter", "filter"), ("birdclf.batch", "batch")]:
        mod = importlib.import_module(module)
        monkeypatch.setattr(mod, "run", lambda folder, cfg, label=label: seen.append(label))
    report = importlib.import_module("birdclf.review.report")
    monkeypatch.setattr(report, "run", lambda cfg: seen.append("report"))
    cli.main(["filter", str(tmp_path)])
    cli.main(["pipeline", str(tmp_path)])
    assert seen == ["filter", "filter", "batch", "report"]


def test_unknown_command_and_set_rejected():
    with pytest.raises(SystemExit):
        cli.main(["nonsense"])
    with pytest.raises(SystemExit):
        cli.main(["evaluate", "--set", "bogus"])


def test_missing_data_messages(monkeypatch, tmp_path):
    monkeypatch.setattr(paths, "CROPS_TSV", tmp_path / "none.tsv")
    monkeypatch.setattr(paths, "FIELD_TEST", tmp_path / "none")
    monkeypatch.setattr(paths, "FIELD_HARD", tmp_path / "none.txt")
    monkeypatch.setattr(paths, "CUB_ROOT", tmp_path / "cub")
    for name in cli.EVAL_SETS:
        assert cli.missing_data(name)
    (tmp_path / "none.tsv").write_text("x")
    assert cli.missing_data("val") is None


def test_recommended_low_conf():
    assert cli.recommended_low_conf(0.9712) == 0.972
    assert cli.recommended_low_conf(1.0000001) is None


def test_calibrate_saves_temperature_and_prints_low_conf(monkeypatch, capsys):
    from birdclf import predict
    from birdclf.training import evaluate

    class Model:
        temperature = 1.5
        saved = False

        def save(self, path=None):
            Model.saved = path

    class Fake:
        model = Model()
        model_name = "fake"
        model_path = "models/that_model.pt"

        def __init__(self, cfg):
            pass

    metrics = {"val": {"temperature": 2.0}, "field_test": {"threshold_at_97": 0.8121}}
    monkeypatch.setattr(predict, "Predictor", Fake)
    monkeypatch.setattr(evaluate, "evaluate_set", lambda cfg, name, p: metrics[name])
    monkeypatch.setattr(cli, "missing_data", lambda name: None if name != "cub" else "no cub")
    cli.run_evaluate({}, "field_test", calibrate=True)  # val is added automatically
    assert Fake.model.temperature == 3.0 and Model.saved == "models/that_model.pt"
    out = capsys.readouterr().out
    assert "low_conf = 0.813" in out


def test_skip_done_resumes_with_the_unfinished_sets(monkeypatch, tmp_path, capsys):
    import json

    from birdclf import predict
    from birdclf.training import evaluate

    class Fake:
        model, model_name = None, "fake model"

        def __init__(self, cfg):
            pass

    metrics = tmp_path / "metrics.json"
    metrics.write_text(json.dumps({"model": "fake model", "sets": {"val": {}, "field_test": {}}}))
    monkeypatch.setattr(paths, "METRICS_JSON", metrics)
    monkeypatch.setattr(predict, "Predictor", Fake)
    ran = []
    monkeypatch.setattr(evaluate, "evaluate_set", lambda cfg, name, p: ran.append(name) or {})
    monkeypatch.setattr(cli, "missing_data", lambda name: None)
    cfg = {"predict": {}}
    cli.run_evaluate(cfg, "all", model="probe_x.pt", skip_done=True)
    assert ran == ["field_hard", "cub"] and cfg["predict"]["model"] == "probe_x.pt"

    metrics.write_text(json.dumps({"model": "another model", "sets": {"val": {}}}))
    ran.clear()
    cli.run_evaluate(cfg, "all", skip_done=True)  # results of a different model don't count
    assert ran == ["val", "field_test", "field_hard", "cub"]
