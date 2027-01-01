"""Classify photos: detect birds -> crop each -> (flip/pad TTA) -> species probabilities.

`Predictor` uses the fine-tuned `BirdModel` when `models/bird_model.pt` exists, otherwise the
linear probe (frozen backbone + `classifier.LinearHead`). Crops are made by the same
`detection` helpers that prepare the training data, so train and inference match.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from birdclf import detection, geo, gpu, imaging, paths
from birdclf.labels import load_common_names, pretty

BATCH = 16  # crops per forward pass
# Class probabilities and backbone features of the same crops, one row each.
Scores = tuple[np.ndarray, np.ndarray]


def model_file(name: str) -> Path:
    """A model file named in the config: models/ first, then training/models/ (probes, blends)."""
    for folder in (paths.MODELS, paths.TRAINING_MODELS):
        if (folder / name).exists():
            return folder / name
    return paths.MODELS / name


class Predictor:
    def __init__(self, cfg: dict, use_crop: bool | None = None):
        self.cfg = cfg
        self.use_crop = cfg["predict"]["use_crop"] if use_crop is None else use_crop
        self.names = load_common_names()
        self._load_model()

    def _load_model(self) -> None:
        """Set classes, model_name, device, img_size and the crop-batch scorer."""
        from birdclf.features import get_device

        device = get_device()
        self.model = None  # BirdModel, when fine-tuned weights exist (needed to calibrate)
        choice = self.cfg["predict"].get("model", "auto")
        bird_path = paths.BIRD_MODEL if choice == "auto" else model_file(choice)
        probe_path = paths.CLASSIFIER if choice == "auto" else model_file(choice)
        if choice != "auto" and not bird_path.exists():
            raise SystemExit(f"[predict] model = {choice!r}: {bird_path} not found.")
        is_probe = choice.startswith("probe_") or choice == paths.CLASSIFIER.name
        if bird_path.exists() and not is_probe:
            from birdclf.model import BirdModel

            self.model = BirdModel.load(bird_path, device)
            self.model_path = bird_path
            self.classes = self.model.classes
            self.model_name = f"{self.model.backbone_name} (fine-tuned)"
            if bird_path != paths.BIRD_MODEL:  # e.g. a WiSE-FT blend: keep results apart
                self.model_name = f"{self.model.backbone_name} (fine-tuned, {bird_path.name})"
            self.img_size = self.model.img_size
            transform = self.model.transform()

            def score(crops: list[Image.Image]) -> Scores:
                import torch

                pixels = torch.stack([transform(c.convert("RGB")) for c in crops])

                def run(start: int, end: int) -> Scores:
                    probs, features = self.model.predict_with_features(pixels[start:end])
                    return probs.cpu().numpy(), features.cpu().numpy()

                return _joined(gpu.in_parts(run, len(crops), BATCH))

        else:
            from birdclf.classifier import LinearHead
            from birdclf.features import Backbone

            head = LinearHead.load(probe_path, device=device)
            backbone = Backbone(head.backbone, device=device)
            self.classes = head.classes
            self.model_name = f"{head.backbone} (linear probe)"
            self.img_size = backbone.img_size

            def score(crops: list[Image.Image]) -> Scores:
                def run(start: int, end: int) -> Scores:
                    features = backbone.embed(crops[start:end])
                    return head.probs(features).cpu().numpy(), features.cpu().numpy()

                return _joined(gpu.in_parts(run, len(crops), BATCH))

        self.device = device
        self._score = score

    def classify_crops(self, crops: list[Image.Image]) -> np.ndarray:
        """Probabilities (N, C) for square crops that are already cut out."""
        if not crops:
            return np.zeros((0, len(self.classes)))
        return self._score_crops(crops)[0]

    def _score_crops(self, crops: list[Image.Image]) -> Scores:
        probs, features = _joined(
            [self._score(crops[i : i + BATCH]) for i in range(0, len(crops), BATCH)]
        )
        return probs.astype(float), features

    def fingerprint(self, img: Image.Image, box: detection.Box) -> np.ndarray:
        """What the bird in this box looks like to the model, the same as in `predict_all`."""
        return _fingerprint(self._score_crops(self._tta_crops(img, box))[1])

    def _base_crops(self, img: Image.Image, box: detection.Box) -> list[Image.Image]:
        """The un-mirrored crops of one bird: one per TTA pad, or the single crop pad."""
        crop_cfg, size = self.cfg["detection"]["crop"], self.img_size
        if not self.cfg["predict"]["tta"]:
            return [detection.crop_box(img, box, crop_cfg["pad"], size)]
        return [detection.crop_box(img, box, pad, size) for pad in self.cfg["predict"]["tta_pads"]]

    def _tta_crops(self, img: Image.Image, box: detection.Box) -> list[Image.Image]:
        crops = self._base_crops(img, box)
        return crops + [ImageOps.mirror(c) for c in crops] if self.cfg["predict"]["tta"] else crops

    def top_bird_crops(self, img: Image.Image) -> tuple[list[Image.Image], bool, bool]:
        """(crops, found, mirror) that `predict_proba` averages for the top-ranked bird.

        `mirror` means each crop is also scored flipped. Lets `wise` cache the crops once and
        re-score them with many weight blends; `predict_proba` uses exactly these crops.
        """
        dets = []
        if self.use_crop:
            dets = detection.detect_birds(img, **self.cfg["detection"]["crop"])[:1]
        if not dets:
            box = detection.full_box(img)
            return [detection.crop_box(img, box, 0.0, self.img_size)], False, False
        return self._base_crops(img, dets[0][0]), True, bool(self.cfg["predict"]["tta"])

    def _whole_frame(self, img: Image.Image, k: int) -> dict:
        box = detection.full_box(img)
        crop = detection.crop_box(img, box, 0.0, self.img_size)
        return self._result(box, 0.0, False, self.classify_crops([crop])[0], k)

    def _analyze(
        self,
        img: Image.Image,
        limit: int,
        k: int,
        check: bool = False,
        factors: np.ndarray | None = None,
    ) -> list[dict]:
        dets = []
        if self.use_crop:
            dets = detection.detect_birds(img, **self.cfg["detection"]["crop"])[:limit]
        if not dets:
            second = self._second_look(img, k, factors) if self.use_crop else None
            return [second or self._whole_frame(img, k)]
        birds = [self._classify_box(img, box, conf, k, factors) for box, conf in dets]
        return self._check_birds(img, birds, k) if check else birds

    def _classify_box(self, img, box, conf: float, k: int, factors) -> dict:
        probs, features = self._score_crops(self._tta_crops(img, box))
        result = self._result(box, conf, True, geo.apply(probs.mean(0), factors), k)
        return {**result, "fingerprint": _fingerprint(features)}

    def _second_look(self, img: Image.Image, k: int, factors) -> dict | None:
        """Nothing was found: try a mirrored and two smaller copies of the photo.

        The detector sometimes overlooks a large, clear bird that it does find in a changed copy.
        Only a confidently named bird counts: on 160 photos of plants and animals the unsure ones
        were all false, and the confident ones on real bird photos (8 of 38 missed) all right.
        """
        if not self.cfg["predict"].get("second_look"):
            return None
        crop_cfg = {**self.cfg["detection"]["crop"], "tile": False}
        w, h = img.size
        for scale, flip in ((1, True), (0.5, False), (0.75, False)):
            copy = ImageOps.mirror(img) if flip else img.resize((int(w * scale), int(h * scale)))
            for (x1, y1, x2, y2), conf in detection.detect_birds(copy, **crop_cfg)[:1]:
                box = (
                    (w - x2, y1, w - x1, y2) if flip else tuple(v / scale for v in (x1, y1, x2, y2))
                )
                bird = self._classify_box(img, box, conf, k, factors)
                if bird["top"][0][1] >= self.cfg["predict"]["low_conf"]:
                    return bird
        return None

    def _check_birds(self, img: Image.Image, birds: list[dict], k: int) -> list[dict]:
        """Mark boxes the not-a-bird check rejects (`not_bird`), real birds first.

        Only boxes below the review threshold are checked; confident birds are never touched.
        If no real bird is left, the photo gets a whole-frame entry with found=False first,
        so it counts as "no bird" everywhere, followed by the rejected boxes.
        """
        from birdclf import nobird

        low = self.cfg["predict"]["low_conf"]
        doubtful = [b for b in birds if b["top"][0][1] < low]
        check = nobird.get_check() if doubtful else None
        if check is None:
            return birds
        for b, p in zip(doubtful, check.bird_prob(img, [b["box"] for b in doubtful]), strict=True):
            b["bird_prob"] = p
            b["not_bird"] = nobird.is_not_bird(b["top"][0][1], p, low)
        real = [b for b in birds if not b.get("not_bird")]
        rejected = [b for b in birds if b.get("not_bird")]
        return real + rejected if real else [self._whole_frame(img, k), *rejected]

    def _result(self, box, conf: float, found: bool, probs: np.ndarray, k: int) -> dict:
        order = np.argsort(-probs)[:k]
        top = [(self.classes[i], float(probs[i])) for i in order]
        return {"box": box, "det_conf": conf, "found": found, "probs": probs, "top": top}

    def predict_all(
        self, img: Image.Image, k: int | None = None, place: tuple[float, float] | None = None
    ) -> list[dict]:
        """Every bird (most prominent first, up to `predict.max_birds`) with its top-k guesses.

        Each dict has box, det_conf, found, probs (all classes) and top [(label, prob), ...].
        A found bird also has its fingerprint: two photos of one bird have similar ones.
        With no bird (or use_crop off) the list holds one entry for the whole frame, found=False.
        Boxes the not-a-bird check rejects come last with not_bird=True (and bird_prob).
        `place` is (latitude, longitude): species never recorded there become less likely.
        """
        p = self.cfg["predict"]
        factors = geo.weights(self.classes, *place) if place else None
        check = p.get("not_bird_check", True)
        return self._analyze(img, p["max_birds"], k or p["top_k"], check, factors)

    def predict_proba(self, img: Image.Image) -> tuple[np.ndarray, bool]:
        """Class probabilities (C,) and whether a bird was found, for the top-ranked bird."""
        crops, found, mirror = self.top_bird_crops(img)
        if mirror:
            crops = crops + [ImageOps.mirror(c) for c in crops]
        return self.classify_crops(crops).mean(0), found

    def predict(self, img: Image.Image, k: int = 5) -> tuple[list[tuple[str, float]], bool]:
        """Return ([(label, prob), ...] top-k, bird_found) for the top-ranked bird."""
        best = self._analyze(img, 1, k)[0]
        return best["top"], best["found"]

    def pretty(self, label: str) -> str:
        return pretty(label, self.names)


def _joined(parts: list[Scores]) -> Scores:
    probs, features = zip(*parts, strict=True)
    return np.concatenate(probs), np.concatenate(features)


def _fingerprint(features: np.ndarray) -> np.ndarray:
    """One vector of length 1 for all crops of a bird. The dot product of two is their likeness."""
    mean = features.mean(0)
    return (mean / max(float(np.linalg.norm(mean)), 1e-12)).astype(np.float32)


def spread(files: list, n: int | None) -> list:
    """`n` files evenly spaced through `files` (all of them if n is None or >= len)."""
    if not n or n >= len(files):
        return list(files)
    return [files[i * len(files) // n] for i in range(n)]


def run(
    folder: Path | None,
    cfg: dict,
    k: int | None = None,
    report: bool | None = None,
    limit: int | None = None,
) -> None:
    """Classify the images in `folder` (`limit`: only that many, evenly spread through it); print
    and save the results, and (unless disabled) write an HTML report under outputs/runs/."""
    folder = Path(folder) if folder else paths.SAMPLES
    k = k or cfg["predict"]["top_k"]
    report = cfg["predict"].get("report", True) if report is None else report
    files = spread(imaging.find_files(folder, recursive=False), limit)
    if not files:
        raise SystemExit(f"No images found in {folder}")

    predictor = Predictor(cfg)
    print("model:", predictor.model_name)
    rep = None
    if report:
        from birdclf.review.predict_report import PredictReport

        rep = PredictReport(cfg, folder, len(files), predictor.model_name, predictor.pretty)
    paths.OUTPUTS.mkdir(parents=True, exist_ok=True)
    texts = []
    with open(paths.RESULTS_TXT, "w", encoding="utf-8") as out:
        for p in files:
            img = imaging.load_image(p)
            birds = predictor.predict_all(img, k)
            lines = [
                p.name + ("" if birds[0]["found"] else "   (no bird detected, used full image)")
            ]
            for n, bird in enumerate(birds, 1):
                if bird.get("not_bird"):
                    lines.append(f"  box {n}: not a bird (bird check {bird['bird_prob']:.2f})")
                    continue
                if bird["found"]:
                    lines.append(f"  bird {n}/{len(birds)}  (detector {bird['det_conf']:.2f})")
                lines += [
                    f"    #{r}: {predictor.pretty(lbl)}  ({prob:.2f})"
                    for r, (lbl, prob) in enumerate(bird["top"], 1)
                ]
            text = "\n".join(lines) + "\n"
            print(text)
            out.write(text + "\n")
            texts.append(text)
            if rep:
                try:
                    rep.add(p, img, birds)
                except Exception as e:  # a report problem must never lose the predictions
                    print(f"report: skipped {p.name}: {e!r}")
    print("saved", paths.RESULTS_TXT)
    if rep:
        print("report:", rep.write("\n".join(texts)))
