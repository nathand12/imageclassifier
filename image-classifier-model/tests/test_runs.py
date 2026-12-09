import json
import signal
from datetime import datetime

import pytest

from birdclf import cli, paths, runs


@pytest.fixture
def outputs(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "OUTPUTS", tmp_path / "outputs")
    monkeypatch.setattr(paths, "DETCHECK", tmp_path / "detcheck")
    paths.OUTPUTS.mkdir()
    (paths.OUTPUTS / "old.json").write_text("{}")  # written before the run: not copied
    return paths.OUTPUTS


def _only_run():
    (run,) = [p for p in paths.RUNS.iterdir() if p.is_dir()]
    return run, json.loads((run / "run.json").read_text())


def test_record_logs_output_copies_results_and_indexes(outputs, capsys):
    with runs.record("evaluate-all", ["evaluate"], {"a": 1}) as run_dir:
        assert runs.current() == run_dir
        print("hello from the command")
        (outputs / "metrics.json").write_text('{"top1": 0.9}')
        (outputs / "noise.log").write_text("logs are not results")
    assert runs.current() is None
    run, meta = _only_run()
    assert run.name.endswith("_evaluate-all")
    assert meta["status"] == "ok" and meta["command"] == "birdclf evaluate"
    assert meta["files"] == ["metrics.json", "report.html"]
    assert (run / "metrics.json").read_text() == '{"top1": 0.9}'
    assert "hello from the command" in (run / "log.txt").read_text()
    assert "hello from the command" in capsys.readouterr().out  # still shown on screen
    assert json.loads((run / "config.json").read_text()) == {"a": 1}
    index = (paths.RUNS / "runs.tsv").read_text().splitlines()
    assert index[0].split("\t") == runs.INDEX_FIELDS and index[1].endswith(run.name)


def test_record_marks_failures_and_keeps_the_traceback(outputs):
    with pytest.raises(ValueError), runs.record("train", ["train"], {}):
        raise ValueError("boom")
    run, meta = _only_run()
    assert meta["status"] == "failed" and meta["error"] == "ValueError: boom"
    assert "Traceback" in (run / "log.txt").read_text()


def test_record_marks_sigterm_as_stopped(outputs):
    with pytest.raises(runs.Stopped), runs.record("fetch", ["fetch"], {}):
        signal.raise_signal(signal.SIGTERM)
    assert _only_run()[1]["status"] == "stopped"
    assert signal.getsignal(signal.SIGTERM) is not runs._on_sigterm  # handler restored


def test_make_dir_never_reuses_a_folder(tmp_path):
    when = datetime(2026, 1, 1)
    assert runs.make_dir(when, "x", tmp_path) != runs.make_dir(when, "x", tmp_path)


def test_run_names(tmp_path):
    parse = cli.build_parser().parse_args
    assert cli.run_name(parse(["evaluate", "--set", "cub"])) == "evaluate-cub"
    assert cli.run_name(parse(["train", "--mode", "probe"])) == "train-probe"
    assert cli.run_name(parse(["detcheck", "sweep"])) == "detcheck-sweep"
    assert cli.run_name(parse(["fetch", "--focus"])) == "fetch-focus"
    assert cli.run_name(parse(["batch", "/mnt/My Trip"])) == "batch_My-Trip"
    (tmp_path / "a.jpg").write_bytes(b"x")
    assert cli.run_name(parse(["predict", str(tmp_path)])) == f"predict_1-image_{tmp_path.name}"
