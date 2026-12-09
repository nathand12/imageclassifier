"""Score every photo for 'contains a bird' and exclude the ones that clearly don't.

Writes outputs/bird_filter.csv (resumable scores), outputs/excluded.txt (read by
`birdclf batch`) and outputs/not_birds.html for checking. To rescue a photo, add its
full path to outputs/keep_anyway.txt and re-run.
"""

import csv
import html
from pathlib import Path

from birdclf import imaging, paths
from birdclf.detection import bird_score
from birdclf.review.pages import write_page

TEMPLATE = Path(__file__).parent / "templates" / "not_birds.html"


def run(folder: Path, cfg: dict) -> None:
    f_cfg = cfg["filter"]
    paths.OUTPUTS.mkdir(parents=True, exist_ok=True)

    scores = {}
    new_file = not paths.BIRD_FILTER_CSV.exists()
    if not new_file:
        with open(paths.BIRD_FILTER_CSV, newline="", encoding="utf-8") as f:
            scores = {r["file"]: float(r["bird_score"]) for r in csv.DictReader(f)}

    files = imaging.find_files(folder)
    print(len(files), "images found")
    with open(paths.BIRD_FILTER_CSV, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new_file:
            w.writerow(["file", "bird_score"])
        for n, p in enumerate(files, 1):
            if str(p) in scores:
                continue
            try:
                best = bird_score(
                    imaging.load_image(p, half_raw=True), f_cfg["imgsz"], f_cfg["conf"]
                )
            except Exception as e:
                print("skip", p, e)
                continue
            scores[str(p)] = best
            w.writerow([str(p), round(best, 3)])
            f.flush()
            if n % 50 == 0:
                print(f"{n}/{len(files)} checked")

    keep_anyway = set()
    if paths.KEEP_ANYWAY_TXT.exists():
        keep_anyway = {
            line.strip()
            for line in paths.KEEP_ANYWAY_TXT.read_text(encoding="utf-8").splitlines()
            if line.strip()
        }

    current = {str(p) for p in files}
    excluded = sorted(
        (
            (s, fp)
            for fp, s in scores.items()
            if fp in current and s < f_cfg["no_bird_below"] and fp not in keep_anyway
        ),
        reverse=True,
    )
    paths.EXCLUDED_TXT.write_text("\n".join(fp for _, fp in excluded), encoding="utf-8")

    cards = []
    for s, fp in excluded:
        try:
            t = imaging.ensure_thumb(fp, paths.THUMBS)
        except Exception:
            continue
        cards.append(
            f'<figure><img loading="lazy" src="thumbs/{t}"><figcaption>'
            f"<b>{s:.2f}</b> {html.escape(Path(fp).name)}<br>"
            f"<small>{html.escape(str(Path(fp).parent))}</small></figcaption></figure>"
        )
    page = TEMPLATE.read_text(encoding="utf-8").replace("__CARDS__", "".join(cards))
    write_page(page, paths.NOT_BIRDS_HTML)

    print(f"\n{len(files)} images: {len(excluded)} excluded, {len(files) - len(excluded)} kept")
    print("Look through:", paths.NOT_BIRDS_HTML)
