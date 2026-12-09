import json

from birdclf import runs
from birdclf.review import run_report

SET = {
    "top1": 0.7,
    "top5": 0.9,
    "acc@50": 0.95,
    "acc@80": 0.85,
    "acc@90": 0.8,
    "threshold_at_97": 0.6,
    "coverage_at_97": 0.4,
    "num_images": 100,
    "num_species": 10,
    "found_rate": 0.99,
    "weakest_species": [{"species": "Mergus_serrator", "accuracy": 0.2, "n": 5}],
    "confusions": [{"true": "Mergus_serrator", "predicted": "Mergus_merganser", "count": 3}],
}


def test_nothing_to_report(tmp_path):
    assert run_report.write(tmp_path) is None
    assert not (tmp_path / "report.html").exists()


def test_evaluate_report(tmp_path):
    (tmp_path / "metrics.json").write_text(json.dumps({"model": "m", "sets": {"field_test": SET}}))
    page = run_report.write(tmp_path).read_text()
    assert "70.0%" in page and "Mergus serrator" in page and "field_test" in page


def test_old_metrics_layout(tmp_path):
    old = {k: v for k, v in SET.items() if k != "num_images"} | {"num_val_images": 100}
    (tmp_path / "metrics.json").write_text(json.dumps(old))
    assert "70.0%" in run_report.build(tmp_path)


def test_bakeoff_marks_post2021_winner(tmp_path):
    results = {
        "a": {"top1": 0.9, "val_post2021": {"top1": 0.5, "num_val": 10}, "img_size": 224},
        "b": {"top1": 0.8, "val_post2021": {"top1": 0.6, "num_val": 10}, "img_size": 384},
        "c": {"error": "RuntimeError('boom')"},
    }
    (tmp_path / "bakeoff.json").write_text(json.dumps(results))
    page = run_report.build(tmp_path)
    assert "b ★" in page and "a ★" not in page and "failed" in page


def test_keeps_a_report_the_command_wrote(tmp_path):
    (tmp_path / "metrics.json").write_text(json.dumps({"sets": {"val": SET}}))
    (tmp_path / "report.html").write_text("mine")
    assert run_report.write(tmp_path) is None
    assert (tmp_path / "report.html").read_text() == "mine"


def test_recorded_run_gets_report(tmp_path, monkeypatch):
    monkeypatch.setattr(runs.paths, "OUTPUTS", tmp_path)
    with runs.record("evaluate", ["evaluate"], {}) as run_dir:
        (tmp_path / "metrics.json").write_text(json.dumps({"sets": {"val": SET}}))
    meta = json.loads((run_dir / "run.json").read_text())
    assert "report.html" in meta["files"]
    assert "Status <b>ok</b>" in (run_dir / "report.html").read_text()


def test_wise_sweep_table_marks_the_chosen_alpha(tmp_path):
    half = {"field_test": {"top1": 0.85, "coverage_at_97": 0.7}, "field_hard": {"acc@80": 0.86}}
    sweep = {"chosen": 0.7, "alphas": {a: {"tune": half, "test": half} for a in ("0.7", "1.0")}}
    (tmp_path / "wise_sweep.json").write_text(json.dumps(sweep))
    page = run_report.build(tmp_path)
    assert "0.70 ★" in page and "1.00 ★" not in page and "85.0%" in page
