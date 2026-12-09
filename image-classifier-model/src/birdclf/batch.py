"""Classify a whole photo/video folder into outputs/predictions.csv (resumable).

- Skips files listed in outputs/excluded.txt (written by `birdclf filter`)
- Writes one row per bird (several rows per photo or video frame when there are several birds)
- Saves low-confidence / no-bird images to outputs/doubtful/ for manual checking
- Updates outputs/focus_species.json with look-alike species for `birdclf fetch --focus`
"""

import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

from birdclf import imaging, paths
from birdclf.predict import Predictor

FIELDS = [
    "file",
    "time_sec",
    "bird_idx",
    "det_conf",
    "bird_found",
    "top1",
    "p1",
    "top2",
    "p2",
    "top3",
    "p3",
    "review_id",
]


def _save_review(img, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    img = img.copy()
    img.thumbnail((1600, 1600))
    img.save(dest, quality=90)


def _read_lines(path: Path) -> set[str]:
    return set(path.read_text(encoding="utf-8").splitlines()) if path.exists() else set()


def _migrate_old_csv() -> None:
    """Move a predictions.csv with the pre-multi-bird header aside so rows stay consistent."""
    csv_path = paths.PREDICTIONS_CSV
    if not csv_path.exists():
        return
    with open(csv_path, newline="", encoding="utf-8") as f:
        header = next(csv.reader(f), [])
    if header == FIELDS:
        return
    dest = csv_path.with_name("predictions_v1.csv")
    n = 1
    while dest.exists():
        n += 1
        dest = csv_path.with_name(f"predictions_v1_{n}.csv")
    csv_path.rename(dest)
    print(f"{csv_path.name} has an old format; renamed to {dest.name}, starting a new one")


def _frame_rows(path: Path, t: float, img, predictor, low_conf: float) -> list[dict]:
    """Classify every bird in one frame; save the frame for review if any bird is doubtful."""
    rows, doubtful = [], []
    birds = [b for b in predictor.predict_all(img, k=3) if not b.get("not_bird")]
    for i, bird in enumerate(birds):
        top = bird["top"] + [("", 0.0)] * (3 - len(bird["top"]))
        (l1, p1), (l2, p2), (l3, p3) = top[:3]
        row = dict(
            file=str(path),
            time_sec=round(t, 1),
            bird_idx=i,
            det_conf=round(bird["det_conf"], 3),
            bird_found=int(bird["found"]),
            top1=l1,
            p1=round(p1, 3),
            top2=l2,
            p2=round(p2, 3),
            top3=l3,
            p3=round(p3, 3),
            review_id="",
        )
        rows.append(row)
        if p1 < low_conf or not bird["found"]:
            doubtful.append(row)
    if doubtful:
        worst = min(doubtful, key=lambda r: r["p1"])
        review_id = hashlib.md5(f"{path}{t}".encode()).hexdigest()[:8]
        sub = "no_bird" if not worst["bird_found"] else "low_confidence"
        _save_review(
            img, paths.REVIEW / sub / f"{worst['p1']:.2f}_{worst['top1']}__{review_id}.jpg"
        )
        for row in doubtful:
            row["review_id"] = review_id
    return rows


def run(folder: Path, cfg: dict) -> None:
    low_conf = cfg["predict"]["low_conf"]
    video = cfg["video"]
    paths.OUTPUTS.mkdir(parents=True, exist_ok=True)

    _migrate_old_csv()
    done = set()
    if paths.PREDICTIONS_CSV.exists():
        with open(paths.PREDICTIONS_CSV, newline="", encoding="utf-8") as f:
            done = {r["file"] for r in csv.DictReader(f)}

    excluded = _read_lines(paths.EXCLUDED_TXT)
    files = [
        p
        for p in imaging.find_files(folder, imaging.IMG_EXT | imaging.VID_EXT)
        if str(p) not in excluded
    ]
    todo = [p for p in files if str(p) not in done]
    print(f"{len(files)} files found, {len(todo)} not yet classified")

    if todo:
        predictor = Predictor(cfg)
        is_new = not paths.PREDICTIONS_CSV.exists()
        with open(paths.PREDICTIONS_CSV, "a", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=FIELDS)
            if is_new:
                writer.writeheader()
            for n, p in enumerate(todo, 1):
                rows = []
                try:
                    for t, img in imaging.frames(p, video["frame_every_sec"], video["max_frames"]):
                        rows += _frame_rows(p, t, img, predictor, low_conf)
                except Exception as e:
                    print("skip", p, e)
                    continue
                writer.writerows(rows)
                f.flush()
                if n % 25 == 0:
                    print(f"{n}/{len(todo)} files")

    summarize()


def summarize() -> None:
    from birdclf.labels import load_common_names, pretty

    if not paths.PREDICTIONS_CSV.exists():
        return
    names = load_common_names()
    with open(paths.PREDICTIONS_CSV, newline="", encoding="utf-8") as f:
        data = list(csv.DictReader(f))
    print(f"\n{len(data)} predictions")
    for lo, hi in [(0, 0.3), (0.3, 0.5), (0.5, 0.7), (0.7, 0.9), (0.9, 1.01)]:
        k = sum(lo <= float(r["p1"]) < hi for r in data)
        print(f"  confidence {lo:.1f}-{min(hi, 1):.1f}: {k}")

    by_species = defaultdict(list)
    for r in data:
        by_species[r["top1"]].append(float(r["p1"]))
    print("\nspecies predicted most often but with low average confidence:")
    low = sorted((sum(v) / len(v), len(v), s) for s, v in by_species.items() if len(v) >= 5)[:15]
    for avg, k, s in low:
        print(f"  {avg:.2f} avg  ({k} predictions)  {pretty(s, names)}")

    pairs = Counter(
        (r["top1"], r["top2"])
        for r in data
        if r["bird_found"] != "0" and float(r["p1"]) - float(r["p2"]) < 0.25
    )
    print("\nlook-alike pairs the model can't separate (top-1 vs top-2 close):")
    for (a, b), k in pairs.most_common(15):
        print(f"  {k:4d}x  {pretty(a, names)}  vs  {pretty(b, names)}")

    focus = set()
    if paths.FOCUS_SPECIES.exists():
        focus = set(json.loads(paths.FOCUS_SPECIES.read_text(encoding="utf-8")))
    for (a, b), _ in pairs.most_common(40):
        focus.update([a, b])
    paths.FOCUS_SPECIES.write_text(json.dumps(sorted(focus), indent=1), encoding="utf-8")
    print(
        f"\n{paths.FOCUS_SPECIES.name} now has {len(focus)} species "
        "(download more of them with `birdclf fetch --focus`)"
    )
