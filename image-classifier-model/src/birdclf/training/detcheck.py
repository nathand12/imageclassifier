"""Detection check set: how well are birds boxed in *your* photos?

`birdclf detcheck build` takes your oldest photos by capture date (`[testset] reference_folders`)
plus everything in data/samples. It runs the detector at a very low threshold, on the full frame and
on 2x2 tiles, so that nearly every box that could be a bird becomes a candidate. The candidates are
packed into numbered contact sheets, cheap to label by eye at about 30 boxes per image:

    training/data/detcheck/candidates.json      the photos and candidate boxes (stable ids)
    training/data/detcheck/sheets/sheet_NN.jpg  30 numbered tiles, candidate outlined in magenta
    training/data/detcheck/previews/NNN.jpg     downscaled photos for the review page
    training/data/detcheck/labels.txt           one line per sheet: "sheet_01: bnnbpb bbnnnu ..."

Labels: b = a bird (one whole individual), p = part of a bird already boxed, or a duplicate box,
n = not a bird, u = can't tell (ignored in the scores).

`birdclf detcheck score` runs the current `[detection.crop]` settings on the same photos and
reports:
- precision: the share of boxes that are real birds
- recall: the share of labelled birds that were found
- first box: whether the first box (the one a single-bird prediction uses) is a real bird

It also writes training/data/detcheck/review.html, which shows every photo with its labelled
boxes so the labels can be spot-checked.
"""

import json
import random
import shutil
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from birdclf import detection, imaging, paths, runs, verify

ROOT = paths.DETCHECK
CANDIDATES = ROOT / "candidates.json"
LABELS_TXT = ROOT / "labels.txt"
MISSED_TXT = ROOT / "missed.txt"  # "<photo idx> <n>": birds no candidate box covers at all
SCORE_JSON = ROOT / "score.json"
RAW_DIR = ROOT / "raw"  # cached raw boxes and birdness scores, so settings replay fast
REVIEW_HTML = ROOT / "review.html"

TILE, COLS, ROWS = 160, 6, 5
PER_SHEET = COLS * ROWS
LABELS = {"b": "bird", "p": "part/duplicate", "n": "not a bird", "u": "unsure"}
COLORS = {"b": "#2f9e44", "p": "#f08c00", "n": "#e03131", "u": "#868e96"}
MATCH_IOU = 0.5  # a detected box takes the label of the candidate it overlaps this much


def _font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Pillow < 10.1
        return ImageFont.load_default()


def iou(a, b) -> float:
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    inter = max(w, 0) * max(h, 0)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def capture_time(path: Path) -> float:
    """When the photo was taken (EXIF DateTimeOriginal), else the file's modification time."""
    try:
        with Image.open(path) as im:
            exif = im.getexif()
            stamp = exif.get_ifd(0x8769).get(36867) or exif.get(306)  # DateTimeOriginal, DateTime
        return datetime.strptime(str(stamp).strip(), "%Y:%m:%d %H:%M:%S").timestamp()
    except Exception:
        return path.stat().st_mtime


def select_photos(cfg: dict) -> list[Path]:
    """The oldest `photos` reference photos (or a seeded random sample), plus data/samples."""
    c = cfg["detcheck"]
    pool = sorted(p for f in cfg["testset"]["reference_folders"] for p in imaging.find_files(f))
    n = min(c["photos"], len(pool))
    if c.get("pick", "oldest") == "oldest":
        picked = sorted(pool, key=lambda p: (capture_time(p), p.name))[:n]
    else:
        picked = sorted(random.Random(c["seed"]).sample(pool, n))
    samples = imaging.find_files(paths.SAMPLES) if c.get("include_samples", True) else []
    return picked + [p for p in samples if p not in picked]


def propose(img: Image.Image, conf: float, imgsz: int, overlap: float, limit: int):
    """Every plausible bird box: full frame + all four tiles at a low threshold, then NMS."""
    dets = detection._detect(img, imgsz, conf)
    for x0, y0, x1, y1 in detection.tile_grid(img.size, overlap):
        for (a, b, c, d), s in detection._detect(img.crop((x0, y0, x1, y1)), imgsz, conf):
            dets.append(((a + x0, b + y0, c + x0, d + y0), s))
    return detection.merge_boxes(dets, iou=0.5)[:limit]  # most confident first


def tile(img: Image.Image, box, number: int) -> Image.Image:
    """A TILE x TILE view around `box` with some context; the box itself is outlined."""
    x1, y1, x2, y2 = box
    side = max(1.6 * max(x2 - x1, y2 - y1), 64)
    left, top = (x1 + x2 - side) / 2, (y1 + y2 - side) / 2
    region = tuple(round(v) for v in (left, top, left + side, top + side))
    t = img.crop(region).resize((TILE, TILE), Image.LANCZOS)  # outside the photo -> black
    s = TILE / (region[2] - region[0])
    d = ImageDraw.Draw(t)
    d.rectangle(
        ((x1 - region[0]) * s, (y1 - region[1]) * s, (x2 - region[0]) * s, (y2 - region[1]) * s),
        outline="#ff00ff",
        width=2,
    )
    font = _font(15)
    label = str(number)
    x0, y0, x1, y1 = d.textbbox((0, 0), label, font=font)
    d.rectangle((0, 0, x1 - x0 + 6, y1 - y0 + 6), fill="black")
    d.text((3 - x0, 3 - y0), label, fill="white", font=font)
    return t


def _write_sheets(tiles: list[Image.Image], first: int) -> None:
    """Contact sheets of PER_SHEET tiles each, numbered from `first`."""
    gap = 4
    (ROOT / "sheets").mkdir(parents=True, exist_ok=True)
    for k in range(0, len(tiles), PER_SHEET):
        chunk = tiles[k : k + PER_SHEET]
        rows = (len(chunk) + COLS - 1) // COLS
        sheet = Image.new("RGB", (COLS * (TILE + gap), rows * (TILE + gap)), "white")
        for i, t in enumerate(chunk):
            sheet.paste(t, ((i % COLS) * (TILE + gap), (i // COLS) * (TILE + gap)))
        sheet.save(ROOT / "sheets" / f"sheet_{first + k // PER_SHEET:02d}.jpg", quality=88)


def build(cfg: dict) -> None:
    c, det = cfg["detcheck"], cfg["detection"]["crop"]
    photos = select_photos(cfg)
    for sub in ("sheets", "previews"):
        (ROOT / sub).mkdir(parents=True, exist_ok=True)
    print(f"{len(photos)} photos -> candidate boxes at conf >= {c['conf']}")
    out, tiles = [], []
    for idx, path in enumerate(photos, 1):
        img = imaging.load_image(path)
        dets = propose(img, c["conf"], det["imgsz"], det["tile_overlap"], c["max_candidates"])
        preview = img.copy()
        preview.thumbnail((1024, 1024))
        preview.save(ROOT / "previews" / f"{idx:03d}.jpg", quality=85)
        cands = []
        for box, conf in dets:
            cid = len(tiles) + 1
            tiles.append(tile(img, box, cid))
            cands.append({"id": cid, "box": [round(v, 1) for v in box], "conf": round(conf, 3)})
        out.append({"idx": idx, "path": str(path), "size": list(img.size), "cands": cands})
        print(f"[{idx}/{len(photos)}] {path.name}: {len(cands)} candidates", flush=True)

    _write_sheets(tiles, 1)
    settings = {"conf": c["conf"], "imgsz": det["imgsz"], "per_sheet": PER_SHEET, "cols": COLS}
    CANDIDATES.write_text(json.dumps({"settings": settings, "photos": out}, indent=1))
    n_sheets = (len(tiles) + PER_SHEET - 1) // PER_SHEET
    print(f"{len(tiles)} candidates on {n_sheets} sheets in {ROOT / 'sheets'}")


def read_labels(path: Path = LABELS_TXT) -> dict[int, str]:
    """`sheet_NN: letters` lines -> {candidate id: letter}. Spaces between letters are ignored."""
    labels: dict[int, str] = {}
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = line.split("#", 1)[0].strip()
        if not line:
            continue
        name, _, letters = line.partition(":")
        sheet = int(name.strip().removeprefix("sheet_"))
        letters = "".join(letters.split())
        if len(letters) > PER_SHEET or set(letters) - set(LABELS):
            raise ValueError(f"{path.name} line {n}: expected up to {PER_SHEET} of {set(LABELS)}")
        for i, ch in enumerate(letters):
            labels[(sheet - 1) * PER_SHEET + i + 1] = ch
    return labels


def read_missed(path: Path = MISSED_TXT) -> dict[int, int]:
    """`<photo idx> <count>` lines: real birds that no candidate box covers (found by eye)."""
    if not path.exists():
        return {}
    out = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].split()
        if line:
            out[int(line[0])] = int(line[1])
    return out


def overlap_smaller(a, b) -> float:
    """Intersection over the smaller box's area."""
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    smaller = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    return max(w, 0) * max(h, 0) / smaller if smaller > 0 else 0.0


def bird_clusters(cands: list[dict], labels: dict[int, str]) -> dict[int, int]:
    """Candidate id -> bird id for candidates labelled 'b'.

    Different detectors can give the same bird boxes that differ too much to match each other;
    two 'b' boxes overlapping by more than half of the smaller one are counted as one bird."""
    birds = [c for c in cands if labels.get(c["id"]) == "b"]
    parent = {c["id"]: c["id"] for c in birds}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for i, a in enumerate(birds):
        for b in birds[i + 1 :]:
            if overlap_smaller(a["box"], b["box"]) > 0.5:
                parent[find(a["id"])] = find(b["id"])
    return {c["id"]: find(c["id"]) for c in birds}


def judge(boxes, cands: list[dict], labels: dict[int, str], clusters=None) -> list[str]:
    """Label each detected box via the candidate it overlaps most; '?' if none matches.

    A second box on a bird that is already matched counts as 'p' (a duplicate)."""
    clusters = bird_clusters(cands, labels) if clusters is None else clusters
    used, kinds = set(), []
    for box in boxes:
        best = max(cands, key=lambda c: iou(box, c["box"]), default=None)
        if best is None or iou(box, best["box"]) < MATCH_IOU:
            kinds.append("?")
            continue
        kind = labels.get(best["id"], "?")
        if kind == "b":
            if clusters[best["id"]] in used:
                kind = "p"
            used.add(clusters[best["id"]])
        kinds.append(kind)
    return kinds


SELECT_DEFAULTS = {
    "conf": 0.15,
    "tile": True,
    "nested": 0.7,
    "rank": "prominence",
    "extra_conf": 0.0,
    "merge": "drop",
    "min_birdness": 0.0,
    "verify_scope": "all",
}
SCORE_MIN_CONF = 0.1  # raw boxes below this are never kept by a setting we try: not verified


def select_params(det: dict) -> dict:
    """Everything that decides the detector's output, from a [detection.crop] section."""
    p = {k: det.get(k, v) for k, v in SELECT_DEFAULTS.items()}
    p["model"] = det.get("model") or paths.YOLO_WEIGHTS.name
    p["verifier"] = det.get("verifier") or verify.DEFAULT
    return p


def _key(box) -> str:
    return ",".join(f"{v:.1f}" for v in box)


def _models(cfg: dict) -> tuple[list[str], list[str]]:
    c, current = cfg["detcheck"], select_params(cfg["detection"]["crop"])
    models = list(dict.fromkeys([current["model"], *c.get("models", [])]))
    verifiers = list(dict.fromkeys([current["verifier"], *c.get("verifiers", [])]))
    return models, verifiers


def build_cache(data: dict, cfg: dict) -> tuple[dict, dict]:
    """Raw boxes of every detector in [detcheck] models (full frame + tiles, low threshold) and
    the birdness of every box and candidate for every verifier, computed once and cached in
    training/data/detcheck/raw/. Each photo is loaded at most once per call."""
    det, conf = cfg["detection"]["crop"], cfg["detcheck"]["conf"]
    models, verifiers = _models(cfg)
    key = {"overlap": det["tile_overlap"], "conf": conf}
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    raw_files = {m: RAW_DIR / f"{Path(m).stem}_{det['imgsz']}.json" for m in models}
    bird_files = {v: RAW_DIR / f"birdness_{v}.json" for v in verifiers}
    raw, bird = {}, {}
    for m, f in raw_files.items():
        cached = json.loads(f.read_text()) if f.exists() else {}
        raw[m] = cached.get("photos", {}) if cached.get("key") == key else {}
    for v, f in bird_files.items():
        bird[v] = json.loads(f.read_text()) if f.exists() else {"cands": {}, "boxes": {}}

    def save():
        for m, f in raw_files.items():
            f.write_text(json.dumps({"key": key, "photos": raw[m]}))
        for v, f in bird_files.items():
            f.write_text(json.dumps(bird[v]))

    dirty = 0
    for ph in data["photos"]:
        i, img = str(ph["idx"]), None
        for m in models:
            if i not in raw[m]:
                img = img or imaging.load_image(ph["path"])
                raw[m][i] = {
                    "full": detection._detect(img, det["imgsz"], conf, m),
                    "tiles": detection.tile_detect(img, det["imgsz"], conf, det["tile_overlap"], m),
                }
        for v in verifiers:
            have = bird[v]["boxes"].setdefault(i, {})
            boxes = {
                _key(b): b
                for m in models
                for part in ("full", "tiles")
                for b, s in raw[m][i][part]
                if s >= SCORE_MIN_CONF
            }
            todo = [b for k, b in boxes.items() if k not in have]
            cands = [c for c in ph["cands"] if str(c["id"]) not in bird[v]["cands"]]
            if todo or cands:
                img = img or imaging.load_image(ph["path"])
                scores = verify.get_verifier(v).scores(img, todo + [c["box"] for c in cands])
                for b, s in zip(todo, scores[: len(todo)], strict=True):
                    have[_key(b)] = round(s, 4)
                for c, s in zip(cands, scores[len(todo) :], strict=True):
                    bird[v]["cands"][str(c["id"])] = round(s, 4)
        if img is not None:
            dirty += 1
            print(f"[{ph['idx']}/{len(data['photos'])}] cached", flush=True)
            if dirty % 20 == 0:
                save()
    if dirty:
        save()
    return raw, bird


def evaluate_photo(ph, labels, missed, raw_ph, lookup, params, max_birds, clusters=None) -> dict:
    """Run one setting on one photo and compare the boxes with the labels."""
    sel = {k: params[k] for k in SELECT_DEFAULTS}
    birdness = lambda boxes: [lookup.get(_key(b), 1.0) for b in boxes]  # noqa: E731
    boxes = [
        b
        for b, _ in detection.select_birds(
            raw_ph["full"], raw_ph["tiles"], **sel, birdness=birdness
        )
    ]
    boxes = boxes[:max_birds]
    clusters = bird_clusters(ph["cands"], labels) if clusters is None else clusters
    kinds = judge(boxes, ph["cands"], labels, clusters)
    found = {
        clusters[c["id"]]
        for c in ph["cands"]
        if c["id"] in clusters and any(iou(b, c["box"]) >= MATCH_IOU for b in boxes)
    }
    gt = len(set(clusters.values())) + missed.get(ph["idx"], 0)
    unknown = [b for b, k in zip(boxes, kinds, strict=True) if k == "?"]
    return {
        "idx": ph["idx"],
        "kinds": "".join(kinds),
        "gt": gt,
        "found": len(found),
        "unknown": unknown,
    }


def summarize(stats: list[dict]) -> dict:
    """Precision (unknown '?' boxes count as wrong), recall, first-box and false-box metrics."""
    tally = dict.fromkeys(["b", "p", "n", "u", "?"], 0)
    for s in stats:
        for k in s["kinds"]:
            tally[k] += 1
    with_bird = [s for s in stats if s["gt"]]
    scored = tally["b"] + tally["p"] + tally["n"] + tally["?"]
    gt = sum(s["gt"] for s in stats)
    return {
        "precision": round(tally["b"] / scored, 4) if scored else 0.0,
        "recall": round(sum(s["found"] for s in stats) / gt, 4) if gt else 0.0,
        "first_box_is_bird": round(
            sum(s["kinds"][:1] == "b" for s in with_bird) / len(with_bird), 4
        )
        if with_bird
        else 0.0,
        "photos_with_false_box": sum(any(k in "pn?" for k in s["kinds"]) for s in stats),
        "photos": len(stats),
        "labelled_birds": gt,
        "boxes": sum(tally.values()),
        "box_labels": tally,
    }


def evaluate(ctx: dict, params: dict) -> list[dict]:
    """Per-photo results of one setting (see `evaluate_photo`)."""
    raw = ctx["raw"][params["model"]]
    birds = ctx["bird"][params["verifier"]]["boxes"]
    out = []
    for ph in ctx["data"]["photos"]:
        i = str(ph["idx"])
        out.append(
            evaluate_photo(
                ph,
                ctx["labels"],
                ctx["missed"],
                raw[i],
                birds.get(i, {}),
                params,
                ctx["max_birds"],
                ctx["clusters"][ph["idx"]],
            )
        )
    return out


def _setup(cfg: dict) -> dict:
    data = json.loads(CANDIDATES.read_text())
    labels, missed = read_labels(), read_missed()
    n_cands = sum(len(p["cands"]) for p in data["photos"])
    if len(labels) < n_cands:
        print(f"warning: {n_cands - len(labels)} of {n_cands} candidates are unlabelled")
    raw, bird = build_cache(data, cfg)
    clusters = {ph["idx"]: bird_clusters(ph["cands"], labels) for ph in data["photos"]}
    return {
        "clusters": clusters,
        "data": data,
        "labels": labels,
        "missed": missed,
        "raw": raw,
        "bird": bird,
        "max_birds": int(cfg["predict"]["max_birds"]),
    }


def _line(r: dict) -> str:
    return (
        f"P {r['precision']:.3f} R {r['recall']:.3f} first {r['first_box_is_bird']:.3f} "
        f"false-box photos {r['photos_with_false_box']:>2}/{r['photos']}"
    )


def _describe(s: dict) -> str:
    tile = "tiles-always" if s["tile"] == "always" else "tiles-if-none"
    check = (
        f"{s['verifier']}>={s['min_birdness']}({s['verify_scope']})"
        if s["min_birdness"] > 0 or s["rank"] == "verified"
        else "no-check"
    )
    return (
        f"{Path(s['model']).stem:<9} conf {s['conf']:<4} {tile:<13} {s['rank']:<10} "
        f"{s['merge']:<5} nested {s['nested']:<3} extra {s['extra_conf']:<3} {check}"
    )


def score(cfg: dict) -> dict:
    """Score the current [detection.crop] settings; write score.json and review.html."""
    ctx = _setup(cfg)
    params = select_params(cfg["detection"]["crop"])
    stats = evaluate(ctx, params)
    result = summarize(stats) | {"settings": params, "per_photo": stats}
    SCORE_JSON.write_text(json.dumps(result, indent=1))
    print(_describe(params))
    print(_line(result), " boxes", result["box_labels"])
    review_page(ctx["data"], ctx["labels"], {p["idx"]: p for p in stats})
    return result


def grid(cfg: dict):
    """Every combination `sweep` tries (plus the current settings)."""
    models, verifiers = _models(cfg)
    yield select_params(cfg["detection"]["crop"])
    for model in models:
        for conf in (0.1, 0.15, 0.25, 0.35):
            for tile in (True, "always"):
                for nested in (0.7, 0.5):
                    for merge in ("drop", "union"):
                        for extra in (0.0, 0.3, 0.5):
                            base = {"model": model, "conf": conf, "tile": tile, "nested": nested}
                            base |= {"merge": merge, "extra_conf": extra}
                            yield base | {
                                "rank": "confidence",
                                "verifier": verifiers[0],
                                "min_birdness": 0.0,
                                "verify_scope": "all",
                            }
                            for v in verifiers:
                                for mb in (0.3, 0.4, 0.5, 0.65, 0.8):
                                    for scope in ("all", "extras"):
                                        for rank in ("confidence", "verified"):
                                            yield base | {
                                                "rank": rank,
                                                "verifier": v,
                                                "min_birdness": mb,
                                                "verify_scope": scope,
                                            }


def _objective(r: dict) -> float:
    return r["precision"] + r["recall"] + r["first_box_is_bird"]


def sweep(cfg: dict, top: int = 20) -> list[dict]:
    """Try every setting in `grid` (no re-detection) and print the best.

    Settings are ranked on the even-numbered photos ("tune") and also reported on the odd ones
    ("test"), which played no part in the choice, so the test numbers are not flattered by
    trying many settings."""
    ctx = _setup(cfg)
    verifier_report(ctx)
    current = select_params(cfg["detection"]["crop"])
    rows, seen = [], set()
    for params in grid(cfg):
        k = json.dumps(params, sort_keys=True)
        if k in seen:
            continue
        seen.add(k)
        stats = evaluate(ctx, params)
        rows.append(
            {
                "settings": params,
                "tune": summarize([s for s in stats if s["idx"] % 2 == 0]),
                "test": summarize([s for s in stats if s["idx"] % 2 == 1]),
                "all": summarize(stats),
                "current": params == current,
            }
        )
    rows.sort(key=lambda r: -_objective(r["tune"]))
    print(f"\n{len(rows)} settings; ranked on tune photos, test = held-out photos")
    for r in rows[:top] + [r for r in rows[top:] if r["current"]]:
        mark = "  <- current" if r["current"] else ""
        print(f"{_describe(r['settings'])}{mark}")
        print(
            f"    tune {_line(r['tune'])}  |  test {_line(r['test'])}"
            f"  |  ?={r['all']['box_labels']['?']}"
        )
    (ROOT / "sweep.json").write_text(json.dumps(rows, indent=1))
    return rows


def verifier_report(ctx: dict) -> None:
    """How well each verifier separates labelled birds from labelled non-birds."""
    labels = ctx["labels"]
    for v, b in ctx["bird"].items():
        pos = [s for i, s in b["cands"].items() if labels.get(int(i)) == "b"]
        neg = [s for i, s in b["cands"].items() if labels.get(int(i)) == "n"]
        if not pos or not neg:
            continue
        auc = sum((p > n) + 0.5 * (p == n) for p in pos for n in neg) / (len(pos) * len(neg))
        cuts = ", ".join(
            f">={t}: keeps {sum(p >= t for p in pos) / len(pos):.0%} birds, "
            f"drops {sum(n < t for n in neg) / len(neg):.0%} non-birds"
            for t in (0.2, 0.35, 0.5, 0.65)
        )
        print(f"verifier {v}: AUC bird vs not-bird {auc:.3f} ({len(pos)} b / {len(neg)} n); {cuts}")


def extend(cfg: dict, top: int = 400) -> int:
    """Add the boxes that promising settings produce but nobody has labelled yet ('?') as new
    candidates, on new sheets numbered after the existing ones. Label them in labels.txt,
    then run `sweep` again."""
    ctx = _setup(cfg)
    data = ctx["data"]
    rows = []
    for params in grid(cfg):
        stats = evaluate(ctx, params)
        s = summarize(stats)
        judged = s["box_labels"]["b"] + s["box_labels"]["p"] + s["box_labels"]["n"]
        known = s["box_labels"]["b"] / judged if judged else 0.0  # ignore unknowns for now
        rows.append((known + s["recall"] + s["first_box_is_bird"], stats))
    rows.sort(key=lambda r: -r[0])
    unknown: dict[int, list] = {}
    for _, stats in rows[:top]:
        for st in stats:
            unknown.setdefault(st["idx"], []).extend(st["unknown"])
    n_cands = max((c["id"] for ph in data["photos"] for c in ph["cands"]), default=0)
    next_id = -(-n_cands // PER_SHEET) * PER_SHEET + 1  # start on a fresh sheet
    first_sheet = (next_id - 1) // PER_SHEET + 1
    tiles = []
    for ph in data["photos"]:
        boxes = [(b, 1.0) for b in unknown.get(ph["idx"], [])]
        fresh = detection.merge_boxes(boxes, iou=0.6)  # the same box from several settings
        if not fresh:
            continue
        img = imaging.load_image(ph["path"])
        for box, _ in fresh:
            cid = next_id + len(tiles)
            tiles.append(tile(img, box, cid))
            ph["cands"].append({"id": cid, "box": [round(v, 1) for v in box], "conf": None})
    if not tiles:
        print("nothing new to label")
        return 0
    shutil.copy2(
        CANDIDATES, CANDIDATES.with_name(f"candidates.before_sheet_{first_sheet:02d}.json")
    )
    _write_sheets(tiles, first_sheet)
    CANDIDATES.write_text(json.dumps(data, indent=1))
    last = first_sheet + (len(tiles) - 1) // PER_SHEET
    print(
        f"{len(tiles)} new candidates on sheets {first_sheet:02d}-{last:02d};"
        f" label them in {LABELS_TXT}"
    )
    return len(tiles)


def review_page(data: dict, labels: dict[int, str], scored: dict | None = None) -> Path:
    """review.html: every photo with its candidate boxes coloured by label, for spot-checking."""
    out = runs.current() or ROOT  # inside `birdclf detcheck score`: that run's folder
    (out / "review").mkdir(parents=True, exist_ok=True)
    cards = []
    for ph in data["photos"]:
        im = Image.open(ROOT / "previews" / f"{ph['idx']:03d}.jpg").convert("RGB")
        s = im.width / ph["size"][0]
        d, font = ImageDraw.Draw(im), _font(14)
        tags = []
        for c in ph["cands"]:
            lab = labels.get(c["id"], "u")
            color = COLORS[lab]
            x1, y1, x2, y2 = (v * s for v in c["box"])
            d.rectangle((x1, y1, x2, y2), outline=color, width=2)
            d.text((x1 + 2, max(y1 - 16, 0)), str(c["id"]), fill=color, font=font)
            tags.append(f'<span style="color:{color}">{c["id"]}:{lab}</span>')
        name = f"review/{ph['idx']:03d}.jpg"
        im.save(out / name, quality=82)
        kinds = "".join(labels.get(c["id"], "u") for c in ph["cands"])
        sc = (scored or {}).get(ph["idx"], {})
        extra = (
            f" · detector kept: {sc['kinds'] or '-'}, missed {sc['gt'] - sc['found']}" if sc else ""
        )
        cards.append(
            f'<figure data-k="{kinds}"><a href="{name}" target="_blank"><img loading="lazy" '
            f'src="{name}"></a><figcaption><b>#{ph["idx"]}</b> {Path(ph["path"]).name}{extra}'
            f"<br>{' '.join(tags) or 'no candidates'}</figcaption></figure>"
        )
    legend = " ".join(
        f'<span style="color:{COLORS[k]}">■ {k} = {v}</span>' for k, v in LABELS.items()
    )
    filters = [("", "All"), ("n", "Has not-a-bird"), ("p", "Has part/duplicate")]
    filters += [("u", "Has unsure"), ("-", "No bird labelled")]
    buttons = "".join(
        f'<button onclick="f(this.dataset.q)" data-q="{q}">{t}</button>' for q, t in filters
    )
    page = f"""<!doctype html><meta charset="utf-8"><title>Detection check</title>
<style>body{{font:14px system-ui,sans-serif;margin:16px;background:#f6f5f1;color:#1d1d1b}}
main{{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:14px}}
figure{{margin:0;background:#fff;border:1px solid #ddd;border-radius:8px;overflow:hidden}}
img{{width:100%;display:block}}figcaption{{padding:8px 10px;line-height:1.5}}
button{{margin:0 6px 12px 0;padding:5px 12px;border-radius:999px;border:1px solid #bbb;
background:#fff}}</style>
<h1>Detection check: {len(data["photos"])} photos</h1><p>{legend}</p>
<p>To correct a label, note the photo and box number, e.g. "#12 box 345 is a bird".</p>
<div>{buttons}</div>
<main>{"".join(cards)}</main>
<script>function f(q){{document.querySelectorAll("figure").forEach(e=>{{const k=e.dataset.k;
e.hidden=q==="-"?k.includes("b"):!k.includes(q)}})}}</script>"""
    (out / REVIEW_HTML.name).write_text(page, encoding="utf-8")
    return out / REVIEW_HTML.name
