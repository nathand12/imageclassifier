"""A readable report.html for a run folder that holds metrics.json and/or bakeoff.json.

`evaluate` and `bakeoff` only write JSON; `runs.record` calls `write(run_dir)` when such a run
ends, so their folders get a page like `predict` and `detcheck score` do. For a run that finished
before this existed:

    python -m birdclf.review.run_report outputs/runs/<run folder>
"""

import json
import sys
from html import escape
from pathlib import Path

from birdclf.labels import load_common_names, pretty

SET_TITLES = {
    "val": "Validation crops (iNaturalist, held-out photographers)",
    "field_test": "Field test (iNaturalist photos picked to look like your camera shots)",
    "field_hard": "Field hard (the hardest part of the field test)",
    "cub": "CUB-200 (independent dataset, full photos)",
}
GLOSSARY = [
    ("Top-1", "the first guess is the right species"),
    ("Top-5", "the right species is among the first five guesses"),
    ("Acc @ 80%", "accuracy on the 80% of photos the model is most sure about"),
    ("97% needs", "the confidence a guess must have so accepted guesses are 97% right"),
    ("Kept at 97%", "the share of photos that clear that confidence"),
    ("Bird found", "the share of photos where the detector found a bird to crop"),
]

CSS = """
:root { --bg:#f6f5f1; --card:#fff; --ink:#1d1d1b; --muted:#6b6a64; --line:#e3e1d9;
        --accent:#2f6f4f; --good:#2f9e44; --bad:#d9480f; color-scheme: light; }
@media (prefers-color-scheme: dark) {
  :root { --bg:#151614; --card:#1f201d; --ink:#ecebe6; --muted:#a3a29b; --line:#34352f;
          --accent:#7cc39b; --good:#69db7c; --bad:#ff8a50; color-scheme: dark; } }
body { margin:0; background:var(--bg); color:var(--ink);
       font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
.wrap { max-width:1100px; margin:0 auto; padding:24px 16px 64px; }
h1 { font-size:22px; margin:0 0 4px; } h2 { font-size:17px; margin:28px 0 8px; }
h3 { font-size:14px; margin:14px 0 6px; }
.meta { color:var(--muted); display:flex; flex-wrap:wrap; gap:4px 18px; }
.meta b { color:var(--ink); font-weight:600; }
.scroll { overflow-x:auto; }
table { border-collapse:collapse; background:var(--card); border:1px solid var(--line);
        border-radius:10px; font-variant-numeric:tabular-nums; min-width:100%; }
th, td { padding:6px 10px; border-bottom:1px solid var(--line); text-align:right;
         white-space:nowrap; }
th:first-child, td:first-child { text-align:left; }
th { color:var(--muted); font-weight:600; font-size:12px; }
tr:last-child td { border-bottom:0; }
tr.win td { font-weight:650; color:var(--accent); }
.good { color:var(--good); } .bad { color:var(--bad); }
details { background:var(--card); border:1px solid var(--line); border-radius:10px;
          padding:10px 14px; margin:10px 0; }
summary { cursor:pointer; font-weight:600; }
.cols { display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:16px; }
.cols table { min-width:0; width:100%; } .cols td:first-child { white-space:normal; }
.note, dl { color:var(--muted); } dt { color:var(--ink); font-weight:600; float:left; width:7.5em; }
dd { margin:0 0 4px 8em; } .failed { color:var(--bad); }
"""


def _pct(v) -> str:
    return "–" if v is None else f"{100 * v:.1f}%"


def _num(v, fmt=".3f") -> str:
    return "–" if v is None else format(v, fmt)


def _table(head: list[str], rows: list[list[str]], classes: list[str] | None = None) -> str:
    th = "".join(f"<th>{escape(h)}</th>" for h in head)
    body = "".join(
        f'<tr class="{c}">' + "".join(f"<td>{cell}</td>" for cell in row) + "</tr>"
        for row, c in zip(rows, classes or [""] * len(rows), strict=True)
    )
    return f'<div class="scroll"><table><tr>{th}</tr>{body}</table></div>'


def _sets(metrics: dict) -> dict:
    """{set name: metrics}; old metrics.json files hold one unnamed val set."""
    return metrics.get("sets") or {"val": metrics}


def evaluate_html(metrics: dict, names: dict) -> str:
    sets = _sets(metrics)
    head = ["Test set", "Photos", "Species", "Top-1", "Top-5", "Acc @ 50%", "Acc @ 80%"]
    head += ["Acc @ 90%", "97% needs", "Kept at 97%", "Bird found"]
    rows = []
    for name, m in sets.items():
        n = m.get("num_images", m.get("num_val_images"))
        rows.append(
            [
                escape(name),
                _num(n, ","),
                _num(m.get("num_species"), ","),
                f"<b>{_pct(m.get('top1'))}</b>",
                _pct(m.get("top5")),
                _pct(m.get("acc@50")),
                _pct(m.get("acc@80")),
                _pct(m.get("acc@90")),
                _num(m.get("threshold_at_97"), ".2f"),
                _pct(m.get("coverage_at_97")),
                _pct(m.get("found_rate")),
            ]
        )
    model = escape(str(metrics.get("model", "?")))
    out = [f"<h2>Accuracy (model: {model})</h2>", _table(head, rows)]
    for name, m in sets.items():
        extra = [
            f"{label} {_num(m[k])}"
            for k, label in (
                ("temperature", "calibration temperature (1.0 = already calibrated):"),
                ("detector_recall_iou50", "detector found the labelled bird (IoU ≥ 0.5):"),
                ("detector_mean_iou", "mean box overlap with the label:"),
            )
            if k in m
        ]
        weak = [
            [escape(pretty(w["species"], names)), _pct(w["accuracy"]), str(w["n"])]
            for w in m.get("weakest_species", [])
        ]
        conf = [
            [
                escape(pretty(c["true"], names)) + " → " + escape(pretty(c["predicted"], names)),
                str(c["count"]),
            ]
            for c in m.get("confusions", [])
        ]
        out.append(
            f"<details{' open' if name == 'field_test' else ''}><summary>"
            f"{escape(SET_TITLES.get(name, name))}</summary>"
            + "".join(f'<p class="note">{escape(e)}</p>' for e in extra)
            + '<div class="cols"><div><h3>Weakest species</h3>'
            + _table(["Species", "Top-1", "Photos"], weak)
            + "</div><div><h3>Most common mix-ups (true → guessed)</h3>"
            + _table(["Pair", "Times"], conf)
            + "</div></div></details>"
        )
    return "\n".join(out)


def bakeoff_html(results: dict) -> str:
    ok = {k: r for k, r in results.items() if "error" not in r}
    post = {k: r.get("val_post2021", {}).get("top1") for k, r in ok.items()}
    best = max((k for k in post if post[k] is not None), key=post.get, default=None)
    head = ["Backbone", "Top-1 post-2021 *", "(photos)", "Top-1 all val", "Top-5"]
    head += ["Acc @ 50%", "Acc @ 80%", "Acc @ 90%", "ms / image", "Input"]
    rows, classes = [], []
    for name, r in results.items():
        if "error" in r:
            rows.append([escape(name), f'<span class="failed">failed: {escape(r["error"])}</span>'])
            rows[-1] += [""] * (len(head) - 2)
            classes.append("")
            continue
        p = r.get("val_post2021", {})
        rows.append(
            [
                escape(name) + (" ★" if name == best else ""),
                _pct(p.get("top1")),
                _num(p.get("num_val"), ","),
                _pct(r.get("top1")),
                _pct(r.get("top5")),
                _pct(r.get("acc@50")),
                _pct(r.get("acc@80")),
                _pct(r.get("acc@90")),
                _num(r.get("embed_ms_per_image"), ".1f"),
                f"{r.get('img_size', '?')} px",
            ]
        )
        classes.append("win" if name == best else "")
    return (
        "<h2>Backbone bake-off</h2>"
        + _table(head, rows, classes)
        + '<p class="note">* The winner (★) is picked on validation photos posted after 2021. '
        "Some backbones were pre-trained on iNaturalist 2021, so older photos could flatter "
        "them.</p>"
    )


def wise_html(sweep: dict) -> str:
    chosen = sweep.get("chosen")
    head = ["α", "Tune: field top-1", "Tune: hard acc@80", "Test: field top-1"]
    head += ["Test: hard acc@80", "Test: named at 97%"]
    rows, classes = [], []
    for a, r in sorted(sweep.get("alphas", {}).items(), key=lambda kv: float(kv[0])):
        tu, te = r["tune"], r["test"]
        rows.append(
            [
                f"{float(a):.2f}" + (" ★" if chosen is not None and float(a) == chosen else ""),
                _pct(tu["field_test"]["top1"]),
                _pct(tu["field_hard"]["acc@80"]),
                _pct(te["field_test"]["top1"]),
                _pct(te["field_hard"]["acc@80"]),
                _pct(te["field_test"]["coverage_at_97"]),
            ]
        )
        classes.append("win" if chosen is not None and float(a) == chosen else "")
    return (
        "<h2>WiSE-FT blends</h2>"
        + _table(head, rows, classes)
        + '<p class="note">α = 1 is the fine-tuned model, α = 0 the pretrained probe. α (★) is '
        "chosen on the tune half of the field test (even positions) and checked on the test half "
        "(odd positions). Uncalibrated (temperature 1).</p>"
    )


def build(run_dir: Path) -> str | None:
    """The page for `run_dir`, or None if it holds nothing to report."""
    run_dir = Path(run_dir)
    metrics_f, bakeoff_f = run_dir / "metrics.json", run_dir / "bakeoff.json"
    wise_f = run_dir / "wise_sweep.json"
    if not metrics_f.exists() and not bakeoff_f.exists() and not wise_f.exists():
        return None
    meta_f = run_dir / "run.json"
    meta = json.loads(meta_f.read_text(encoding="utf-8")) if meta_f.exists() else {}
    names = load_common_names()
    body = []
    if metrics_f.exists():
        body.append(evaluate_html(json.loads(metrics_f.read_text(encoding="utf-8")), names))
    if bakeoff_f.exists():
        body.append(bakeoff_html(json.loads(bakeoff_f.read_text(encoding="utf-8"))))
    if wise_f.exists():
        body.append(wise_html(json.loads(wise_f.read_text(encoding="utf-8"))))
    secs = meta.get("seconds")
    facts = [
        ("Command", meta.get("command", "?")),
        ("Started", meta.get("started", "?")),
        ("Took", "–" if secs is None else f"{secs / 60:.1f} min"),
        ("Status", meta.get("status", "?")),
    ]
    meta_html = "".join(f"<span>{k} <b>{escape(str(v))}</b></span>" for k, v in facts)
    gloss = "".join(f"<dt>{escape(t)}</dt><dd>{escape(d)}</dd>" for t, d in GLOSSARY)
    return (
        f"<!doctype html><html lang='en'><head><meta charset='utf-8'>"
        f"<meta name='viewport' content='width=device-width, initial-scale=1'>"
        f"<title>{escape(run_dir.name)}</title><style>{CSS}</style></head><body>"
        f"<div class='wrap'><h1>{escape(run_dir.name)}</h1><div class='meta'>{meta_html}</div>"
        + "\n".join(body)
        + f"<h2>What the columns mean</h2><dl>{gloss}</dl></div></body></html>"
    )


def write(run_dir: Path) -> Path | None:
    """Write `run_dir/report.html` (unless the command wrote its own); return its path."""
    out = Path(run_dir) / "report.html"
    if out.exists():
        return None
    page = build(run_dir)
    if page is None:
        return None
    out.write_text(page, encoding="utf-8")
    return out


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        page = build(Path(arg))  # an explicit re-run rebuilds the page
        if page is None:
            print(f"{arg}: no metrics.json or bakeoff.json")
            continue
        out = Path(arg) / "report.html"
        out.write_text(page, encoding="utf-8")
        print(out)
