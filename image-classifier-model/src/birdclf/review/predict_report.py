"""Self-contained HTML report for one `birdclf predict` run.

Every run gets its own folder, named after when it ran, how many images it saw and where they
came from, e.g. ``outputs/runs/2026-11-03_013210_predict_20-images_samples/``:

    report.html     open in a browser; works offline and can be moved or zipped as a whole
    results.json    the same results, machine-readable
    results.txt     the plain-text listing `predict` prints
    images/         each photo with numbered bird boxes, plus the crop the model classified
"""

import json
import time
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from birdclf import detection, paths, runs
from birdclf.review.pages import photo_link
from birdclf.runs import slug

TEMPLATE = Path(__file__).parent / "templates" / "predict_report.html"
BOX_COLORS = ["#e8590c", "#1c7ed6", "#2f9e44", "#ae3ec9", "#f08c00"]  # bird 1..5, then repeat
NOT_BIRD_COLOR = "#6b7280"  # grey: a box the not-a-bird check rejected


def run_name(n_images: int, source: Path) -> str:
    """'predict_20-images_samples': what ran, on how many images, from which folder."""
    noun = "image" if n_images == 1 else "images"
    return f"predict_{n_images}-{noun}_{slug(Path(source).name)}"


def run_dir_name(when: datetime, n_images: int, source: Path) -> str:
    return f"{when:%Y-%m-%d_%H%M%S}_{run_name(n_images, source)}"


def make_run_dir(when: datetime, n_images: int, source: Path, root: Path | None = None) -> Path:
    """Create and return a new, unique run folder under `root` (default outputs/runs)."""
    root = Path(root or paths.RUNS)
    base = root / run_dir_name(when, n_images, source)
    out, n = base, 2
    while out.exists():
        out = base.with_name(f"{base.name}-{n}")
        n += 1
    (out / "images").mkdir(parents=True)
    return out


def _font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Pillow < 10.1
        return ImageFont.load_default()


def annotate(
    img: Image.Image, birds: list[dict], max_side: int, labels: list[str] | None = None
) -> Image.Image:
    """Downscaled copy of `img` with a numbered box around every detected bird.

    `labels` (one per bird) is written next to the number, e.g. "Wood Duck 98%".
    """
    preview = img.copy()
    preview.thumbnail((max_side, max_side))
    scale = preview.width / img.width
    draw = ImageDraw.Draw(preview)
    line = max(2, round(max(preview.size) / 300))
    font = _font(max(14, round(max(preview.size) / 48)))
    placed: list[tuple[float, float, float, float]] = []
    for n, bird in enumerate(birds, 1):
        if not bird["found"]:
            continue
        color = NOT_BIRD_COLOR if bird.get("not_bird") else BOX_COLORS[(n - 1) % len(BOX_COLORS)]
        x1, y1, x2, y2 = (v * scale for v in bird["box"])
        draw.rectangle((x1, y1, x2, y2), outline=color, width=line)
        tag = f"{n}  {labels[n - 1]}" if labels and labels[n - 1] else str(n)
        left, top, right, bottom = draw.textbbox((0, 0), tag, font=font)
        tw, th, pad = right - left, bottom - top, line + 1
        lw, lh = tw + 2 * pad, th + 2 * pad
        tx = min(max(0.0, x1), max(0.0, preview.width - lw))  # keep the label inside the photo
        above = y1 - lh >= 0
        ty0 = y1 - lh if above else y1
        step = -(lh + 2) if above and ty0 - len(placed) * (lh + 2) >= 0 else lh + 2
        ty = ty0
        for k in range(len(placed) + 1):  # stack away from labels already placed
            ty = ty0 + k * step
            if not any(
                tx < r[2] and tx + lw > r[0] and ty < r[3] and ty + lh > r[1] for r in placed
            ):
                break
        placed.append((tx, ty, tx + lw, ty + lh))
        draw.rectangle((tx, ty, tx + lw, ty + lh), fill=color)
        draw.text((tx + pad - left, ty + pad - top), tag, fill="white", font=font)
    return preview


def common_name(pretty_name: str) -> str:
    """'Wood Duck (Aix sponsa)' -> 'Wood Duck' (a scientific-only name is kept whole)."""
    return pretty_name.split(" (")[0]


class PredictReport:
    """Collects one entry per image during a predict run, then writes the report folder."""

    def __init__(self, cfg: dict, source: Path, n_images: int, model_name: str, pretty):
        self.cfg = cfg
        self.source = Path(source)
        self.model_name = model_name
        self.pretty = pretty  # label -> "Common Name (Genus species)"
        self.started = datetime.now()
        self._t0 = time.perf_counter()
        # inside `birdclf predict` the report goes into the command's own run folder
        self.dir = runs.current() or make_run_dir(self.started, n_images, self.source)
        (self.dir / "images").mkdir(parents=True, exist_ok=True)
        self.items: list[dict] = []
        p = cfg["predict"]
        self.low_conf = float(p["low_conf"])
        self.preview_side = int(p.get("report_image_size", 1024))
        self.crop_side = int(p.get("report_crop_size", 224))

    def add(self, path: Path, img: Image.Image, birds: list[dict]) -> None:
        idx = len(self.items) + 1
        stem = f"{idx:03d}_{slug(Path(path).stem, 60)}"
        labels = [
            "not a bird"
            if b.get("not_bird")
            else f"{common_name(self.pretty(b['top'][0][0]))} {b['top'][0][1]:.0%}"
            + (" ?" if b["top"][0][1] < self.low_conf else "")
            if b["found"] and b["top"]
            else ""
            for b in birds
        ]
        annotate(img, birds, self.preview_side, labels).save(
            self.dir / "images" / f"{stem}.jpg", quality=85
        )
        pad = self.cfg["detection"]["crop"]["pad"]
        out_birds = []
        for n, bird in enumerate(birds, 1):
            crop_name = None
            if bird["found"]:
                crop_name = f"{stem}_bird{n}.jpg"
                crop = detection.crop_box(img, bird["box"], pad, self.crop_side)
                crop.save(self.dir / "images" / crop_name, quality=85)
            top = [
                {"label": lbl, "name": self.pretty(lbl), "prob": round(float(prob), 4)}
                for lbl, prob in bird["top"]
            ]
            out_birds.append(
                {
                    "n": n,
                    "found": bool(bird["found"]),
                    "det_conf": round(float(bird["det_conf"]), 3),
                    "box": [round(float(v), 1) for v in bird["box"]],
                    "crop": f"images/{crop_name}" if crop_name else None,
                    "color": NOT_BIRD_COLOR
                    if bird.get("not_bird")
                    else BOX_COLORS[(n - 1) % len(BOX_COLORS)],
                    "top": top,
                    "not_bird": bool(bird.get("not_bird")),
                    "bird_prob": None
                    if bird.get("bird_prob") is None
                    else round(float(bird["bird_prob"]), 3),
                    "review": bool(top)
                    and top[0]["prob"] < self.low_conf
                    and not bird.get("not_bird"),
                }
            )
        if not out_birds or not out_birds[0]["found"]:
            status = "nobird"
        elif any(b["review"] for b in out_birds):
            status = "review"
        else:
            status = "ok"
        self.items.append(
            {
                "idx": idx,
                "name": Path(path).name,
                "path": str(path),
                "uri": photo_link(path, self.cfg),
                "image": f"images/{stem}.jpg",
                "size": list(img.size),
                "status": status,
                "birds": out_birds,
            }
        )

    def summary(self) -> dict:
        birds = [b for it in self.items for b in it["birds"] if b["found"] and not b["not_bird"]]
        species: dict[str, dict] = {}
        for b in birds:
            if not b["review"] and b["top"]:
                s = species.setdefault(b["top"][0]["name"], {"count": 0, "best": 0.0})
                s["count"] += 1
                s["best"] = max(s["best"], b["top"][0]["prob"])
        return {
            "images": len(self.items),
            "birds": len(birds),
            "confident": sum(not b["review"] for b in birds),
            "review": sum(b["review"] for b in birds),
            "no_bird": sum(it["status"] == "nobird" for it in self.items),
            "not_bird_boxes": sum(b["not_bird"] for it in self.items for b in it["birds"]),
            "species": sorted(
                ({"name": k, **v} for k, v in species.items()),
                key=lambda s: (-s["count"], s["name"]),
            ),
        }

    def write(self, results_txt: str = "") -> Path:
        """Write report.html, results.json and results.txt; return the report path."""
        seconds = time.perf_counter() - self._t0
        meta = {
            "run": self.dir.name,
            "started": self.started.isoformat(timespec="seconds"),
            "seconds": round(seconds, 1),
            "source": str(self.source),
            "model": self.model_name,
            "low_conf": self.low_conf,
            "tta": bool(self.cfg["predict"].get("tta", False)),
            "max_birds": int(self.cfg["predict"]["max_birds"]),
        }
        data = {"meta": meta, "summary": self.summary(), "items": self.items}
        (self.dir / "results.json").write_text(
            json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8"
        )
        if results_txt:
            (self.dir / "results.txt").write_text(results_txt, encoding="utf-8")
        payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
        page = TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", payload)
        report = self.dir / "report.html"
        report.write_text(page, encoding="utf-8")
        return report
