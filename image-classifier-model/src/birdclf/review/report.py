"""Build outputs/report.html (searchable gallery, species table, look-alike pairs)."""

import csv
import json
from pathlib import Path

from birdclf import imaging, paths
from birdclf.labels import load_common_names, pretty
from birdclf.review.pages import photo_link, write_page

TEMPLATE = Path(__file__).parent / "templates" / "report.html"


def run(cfg: dict | None = None) -> None:
    cfg = cfg or {}
    if not paths.PREDICTIONS_CSV.exists():
        raise SystemExit(f"{paths.PREDICTIONS_CSV} not found -- run `birdclf batch` first.")
    names = load_common_names()
    with open(paths.PREDICTIONS_CSV, newline="", encoding="utf-8") as f:
        data = list(csv.DictReader(f))

    rows = []
    for n, r in enumerate(data, 1):
        try:
            t = imaging.ensure_thumb(r["file"], paths.THUMBS)
        except Exception as e:
            print("no thumbnail for", r["file"], e)
            continue
        # several birds in one photo give several rows that share a thumbnail
        bird = int(r.get("bird_idx") or 0)
        rows.append(
            {
                "t": "thumbs/" + t,
                "u": photo_link(r["file"], cfg),
                "n": Path(r["file"]).name + (f" (bird {bird + 1})" if bird else ""),
                "f": r["file"],
                "a": pretty(r["top1"], names),
                "p": float(r["p1"]),
                "b": pretty(r["top2"], names),
                "q": float(r["p2"]),
                "c": pretty(r["top3"], names),
                "r": float(r["p3"]),
                "nb": int(r["bird_found"]),
            }
        )
        if n % 100 == 0:
            print(f"{n}/{len(data)} thumbnails")

    data_json = json.dumps(rows).replace("</", "<\\/")
    page = TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", data_json)
    write_page(page, paths.REPORT_HTML)
    print("Done. Open", paths.REPORT_HTML, "in your browser")
