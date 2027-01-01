"""Pick up to four clear, openly licensed photos per species.

Candidates come from iNaturalist (top-voted research-grade observations, adults first, and the
taxon's curated photos) and, as a fallback, the species' Wikidata/Commons image. Only photos
whose license allows commercial use and that carry a credit are considered (``web.photo_is_open``).

With a model service URL, every candidate is run through the project's own detector and
classifier (``POST /classify``). A photo counts as clear when the detector finds the bird at a
useful size and the classifier names the right species with confidence: if the model cannot
tell what it is, a person flicking through the field guide probably can't either. The bird must
also look good to a person: `clarity` measures how sharp, large and well lit it is. Results are
cached in ``<cache>`` so a rebuild does not classify again.
"""

from __future__ import annotations

import hashlib
import io
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image

from species_info.http import Http
from species_info.sources import web

MAX_PHOTOS = 4  # photos kept per species
MAX_LABELLED = 12  # candidates looked at for one female or juvenile
MAX_CANDIDATES = 16  # photos scored per species at most
GOOD_ENOUGH = 0.8  # stop scoring once MAX_PHOTOS photos reach this score
MIN_SCORE = 0.35  # below this a photo is not used when the model is available
MAX_PER_PHOTOGRAPHER = 2
UNKNOWN_CLARITY = 0.5  # photos that were not measured
MALE_FIRST = 0.7  # a male photo leads when it is at least this good, compared with the best

# iNaturalist annotation "Life Stage" (term 1) = "Adult" (value 2).
ADULT = {"term_id": 1, "term_value_id": 2}
# iNaturalist annotation "Sex" (term 9): Female (value 10), Male (value 11).
MALE = {"term_id": 9, "term_value_id": 11}
FEMALE = {"term_id": 9, "term_value_id": 10}
SEX = {10: "female", 11: "male"}
JUVENILE = {"term_id": 1, "term_value_id": 8}
# Observations annotated with any of these are skipped: (term, value) =
# Alive or Dead: Dead; Life Stage: Juvenile, Egg; Evidence of Presence: anything but Organism.
UNWANTED = {(17, 19), (1, 7), (1, 8)} | {(22, v) for v in (23, 25, 26, 27, 28, 30, 31, 35)}


def _labels(obs: dict) -> set[tuple[int, int]]:
    return {(a.get("controlled_attribute_id"), a.get("controlled_value_id"))
            for a in obs.get("annotations") or []}


def _unwanted(obs: dict) -> bool:
    return bool(_labels(obs) & UNWANTED)


def _certain(obs: dict, wanted: tuple[int, int]) -> bool:
    """True when ``wanted`` is the observation's only sex or life stage, and nothing else is odd.

    Two sexes or two ages mean several birds, and the label may be about another one.
    """
    labels = _labels(obs)
    same_kind = {label for label in labels if label[0] == wanted[0]}
    sexes = {label for label in labels if label[0] == 9}
    return same_kind == {wanted} and len(sexes) <= 1 and not labels & (UNWANTED - {wanted})


# --- candidates -------------------------------------------------------------------------------


def _sex(obs: dict) -> str | None:
    for a in obs.get("annotations") or []:
        if a.get("controlled_attribute_id") == 9 and a.get("controlled_value_id") in SEX:
            return SEX[a["controlled_value_id"]]
    return None


def observation_photos(http: Http, taxon_id: int, annotation: dict | None,
                       order_by: str = "votes") -> list[dict]:
    """The first photo of each research-grade observation with an open license.

    ``annotation`` narrows the search, e.g. ADULT or MALE. ``order_by="votes"`` gives the most
    faved photos (often the best, but also the oddest birds: leucistic, domestic, hybrids);
    ``"observed_on"`` gives the latest ones, a typical cross-section. Each photo carries the
    observation's sex annotation ("male", "female" or None).
    """
    params = {
        "taxon_id": taxon_id,
        "photo_license": web.INAT_OPEN_LICENSE_CODES,
        "quality_grade": "research",
        "photos": "true",
        "order_by": order_by,
        "per_page": 20,
    }
    if annotation:
        params.update(annotation)
    data = http.get_json(web.INAT_OBSERVATIONS, params)
    out = []
    for obs in data.get("results", []):
        if _unwanted(obs):
            continue
        for photo in obs.get("photos") or []:
            picked = web.inat_photo(photo)
            if web.photo_is_open(picked):
                out.append({**picked, "sex": _sex(obs)})
                break  # the observer's lead photo only: one per observation
    return out


def labelled_photos(http: Http, taxon_id: int, annotation: dict) -> list[dict]:
    """Photos of females or juveniles (``FEMALE`` or ``JUVENILE``), the most faved first.

    ``life_stage`` is "juvenile" or None. iNaturalist has no "immature", so neither has the guide.
    """
    wanted = (annotation["term_id"], annotation["term_value_id"])
    params = {
        "taxon_id": taxon_id,
        "photo_license": web.INAT_OPEN_LICENSE_CODES,
        "quality_grade": "research",
        "photos": "true",
        "order_by": "votes",
        "per_page": 30,
        **annotation,
    }
    out = []
    for obs in http.get_json(web.INAT_OBSERVATIONS, params).get("results", []):
        lead = web.inat_photo((obs.get("photos") or [None])[0])
        if _certain(obs, wanted) and web.photo_is_open(lead):
            stage = "juvenile" if wanted == (1, 8) else None
            out.append({**lead, "sex": _sex(obs), "life_stage": stage})
    return out


def candidates(http: Http, taxon_id: int | None, curated: list[dict],
               default: dict | None, commons: dict | None) -> list[dict]:
    """Open, credited candidate photos, best guesses first, without duplicates."""
    pool: list[dict] = []
    if taxon_id:
        # Males first: the field guide leads with a male photo where it can. Recent rather
        # than most-faved, so the lead photo shows a typical male, not an oddity.
        pool += observation_photos(http, taxon_id, MALE, order_by="observed_on")[:6]
        pool += observation_photos(http, taxon_id, ADULT)
        pool += [p for p in curated if web.photo_is_open(p)]
        if len(pool) < 8:
            pool += observation_photos(http, taxon_id, None)
    if web.photo_is_open(default):
        pool.append(default)
    if web.photo_is_open(commons):
        pool.append(commons)
    seen: set[str] = set()
    out = []
    for p in pool:
        if p["url"] not in seen:
            seen.add(p["url"])
            out.append(p)
    return out[:MAX_CANDIDATES]


def thumb_url(photo: dict) -> str | None:
    """A ~240 px version for cards: iNat "small", or a 250 px Commons thumbnail."""
    url = photo.get("url") or ""
    if photo.get("source") == "iNaturalist" and "/medium." in url:
        return url.replace("/medium.", "/small.")
    if "/thumb/" in url and re.search(r"/\d+px-", url):
        return re.sub(r"/\d+px-", "/250px-", url)
    return None


def large_url(photo: dict) -> str | None:
    """The ~1024 px version of an iNaturalist photo, None for other sources."""
    url = photo.get("url") or ""
    if photo.get("source") == "iNaturalist" and "/medium." in url:
        return url.replace("/medium.", "/large.")
    return None


# --- scoring ----------------------------------------------------------------------------------


def score_result(result: dict, label: str) -> dict:
    """How clearly a photo shows ``label``, from a /classify response. Score is 0 to 1.

    The largest detected bird must be classified as ``label``; the score is the classifier's
    confidence, scaled down when the bird is small in the frame, cut off at three or more
    edges, or shares the photo with other birds.
    """
    birds = result.get("birds") or []
    if not birds:
        return {"score": 0.0, "reason": "no bird detected"}
    width, height = result["image"]["width"], result["image"]["height"]

    def area(b):
        box = b["box"]
        return max(0, box["x2"] - box["x1"]) * max(0, box["y2"] - box["y1"])

    bird = max(birds, key=area)
    top = (bird.get("top") or [{}])[0]
    conf = float(top.get("confidence") or 0.0)
    frac = area(bird) / max(1, width * height)
    # How plainly a bird of any species is in view: the fallback when none is classified right.
    visible = round(min(1.0, frac / 0.2) * float(bird.get("detector_confidence") or 0.0), 4)
    if top.get("label") != label:
        return {"score": 0.0, "visible": visible,
                "reason": f"classified as {top.get('label')} ({conf:.2f})"}

    size = min(1.0, max(0.0, (frac - 0.02) / 0.18))  # 2% of the frame -> 0, 20%+ -> 1
    box = bird["box"]
    margin = 2
    edges = sum([box["x1"] <= margin, box["y1"] <= margin,
                 box["x2"] >= width - margin, box["y2"] >= height - margin])
    cut = 0.5 if edges >= 3 else 1.0
    others = sum(1 for b in birds if b is not bird and b.get("detector_confidence", 0) >= 0.5)
    crowd = 0.85 if others else 1.0
    score = conf * size * cut * crowd
    return {"score": round(score, 4), "visible": visible, "confidence": round(conf, 4),
            "box": box, "width": width, "bird_frac": round(frac, 3),
            "edges": edges, "other_birds": others}


def _ramp(value: float, low: float, high: float) -> float:
    return min(1.0, max(0.0, (value - low) / (high - low)))


def clarity(image: Image.Image, box: dict, width: int) -> float:
    """How good the bird looks to a person, 0 to 1: sharp, large enough and well lit.

    ``box`` is the bird's place in a version of the photo that is ``width`` pixels wide. The limits
    were set by looking at the guide's photos in order of each measure.
    """
    zoom = image.width / width
    crop = image.convert("L").crop(tuple(int(box[k] * zoom) for k in ("x1", "y1", "x2", "y2")))
    size = min(crop.size)
    crop.thumbnail((320, 320))  # so sharpness is judged at the size people see
    grey = np.asarray(crop, dtype=float)
    if min(grey.shape) < 20:
        return 0.0
    rim = min(grey.shape) // 10
    inner = grey[rim:-rim, rim:-rim]
    edges = np.abs(
        4 * inner[1:-1, 1:-1]
        - inner[:-2, 1:-1] - inner[2:, 1:-1] - inner[1:-1, :-2] - inner[1:-1, 2:]
    )  # fmt: skip
    # The strongest edges, against the bird's own contrast: a plain bird can be sharp too.
    sharp = float(np.percentile(edges, 95)) / (float(inner.std()) + 8)
    light = float(inner.mean())
    lit = _ramp(light, 25, 75) * (1 - 0.5 * _ramp(light, 190, 240))
    tall = 0.85 if image.height > 1.25 * image.width else 1.0  # leaves the wide box half empty
    return round(_ramp(sharp, 0.2, 0.8) * (0.3 + 0.7 * _ramp(size, 100, 320)) * lit * tall, 4)


class PhotoScorer:
    """Runs photos through the model service, with an on-disk cache of the results."""

    def __init__(self, model_url: str, cache_dir: Path, user_agent: str, workers: int = 4):
        self.model_url = model_url.rstrip("/")
        self.cache_dir = Path(cache_dir) / "photo_scores"
        self.clarity_dir = Path(cache_dir) / "photo_clarity"
        self.workers = workers
        self.session = requests.Session()
        self.session.headers["User-Agent"] = user_agent
        health = self.session.get(f"{self.model_url}/health", timeout=30).json()
        if health.get("status") != "ok":
            raise RuntimeError(f"Model service is not ready: {health}")
        self.model_version = health.get("model_version")
        self.classified = 0

    def _classify(self, url: str) -> dict | None:
        key = hashlib.sha1(f"{self.model_version}\n{url}".encode()).hexdigest()
        path = self.cache_dir / f"{key}.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
        try:
            img = self.session.get(url, timeout=60)
            img.raise_for_status()
            kind = "image/png" if url.lower().endswith(".png") else "image/jpeg"
            resp = self.session.post(f"{self.model_url}/classify", timeout=180,
                                     files={"image": ("photo", img.content, kind)})
            resp.raise_for_status()
            result = resp.json()
        except requests.RequestException as exc:
            print(f"    skipped {url}: {exc}", flush=True)
            return None
        self.classified += 1
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(result), encoding="utf-8")
        return result

    def _clarity(self, photo: dict, result: dict) -> float | None:
        """``clarity`` of the large version; None when there is none or it does not load."""
        url = large_url(photo)
        if url is None or not result.get("box"):
            return None
        path = self.clarity_dir / f"{hashlib.sha1(url.encode()).hexdigest()}.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
        try:
            answer = self.session.get(url, timeout=60)
            answer.raise_for_status()
            value = clarity(Image.open(io.BytesIO(answer.content)), result["box"], result["width"])
        except (requests.RequestException, OSError) as exc:
            print(f"    no clarity for {url}: {exc}", flush=True)
            return None
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value), encoding="utf-8")
        return value

    def _judge(self, photo: dict, label: str) -> dict | None:
        answer = self._classify(photo["url"])
        if answer is None:
            return None
        result = score_result(answer, label)
        if result["score"] >= MIN_SCORE:
            value = self._clarity(photo, result)
            result["clarity"] = UNKNOWN_CLARITY if value is None else value
        return result

    def score(self, photos: list[dict], label: str) -> list[tuple[dict, dict]]:
        """(photo, score) pairs, scored in batches until enough clear photos are found."""
        scored: list[tuple[dict, dict]] = []
        with ThreadPoolExecutor(self.workers) as pool:
            for i in range(0, len(photos), self.workers):
                batch = photos[i : i + self.workers]
                results = pool.map(lambda p: self._judge(p, label), batch)
                for photo, result in zip(batch, results, strict=True):
                    if result is not None:
                        scored.append((photo, result))
                if sum(quality(s) >= GOOD_ENOUGH for _, s in scored) >= MAX_PHOTOS:
                    break
        return scored


def quality(result: dict) -> float:
    """Recognisable and good to look at; a photo needs both."""
    return result["score"] * (0.25 + 0.75 * result.get("clarity", UNKNOWN_CLARITY))


def choose(scored: list[tuple[dict, dict]]) -> list[dict]:
    """Best photos first, at most MAX_PER_PHOTOGRAPHER from one person.

    The best male photo comes first, unless it is much worse than the best photo.
    """
    ranked = sorted((pair for pair in scored if pair[1]["score"] >= MIN_SCORE),
                    key=lambda pair: -quality(pair[1]))
    males = [pair for pair in ranked if pair[0].get("sex") == "male"]
    if males and quality(males[0][1]) >= MALE_FIRST * quality(ranked[0][1]):
        ranked.remove(males[0])
        ranked.insert(0, males[0])
    out: list[dict] = []
    per_person: dict[str, int] = {}
    for photo, _ in ranked:
        person = _photographer(photo.get("credit"))
        if per_person.get(person, 0) >= MAX_PER_PHOTOGRAPHER:
            continue
        per_person[person] = per_person.get(person, 0) + 1
        out.append(photo)
        if len(out) == MAX_PHOTOS:
            break
    return out


def best_labelled(scored: list[tuple[dict, dict]]) -> tuple[dict, dict] | None:
    """The best photo with a female or juvenile, or None when none is clear.

    The bird must be alone: beside a parent or a mate, the label may be about the other bird.
    """
    alone = [pair for pair in scored
             if pair[1]["score"] >= MIN_SCORE and not pair[1].get("other_birds")]
    return max(alone, key=lambda pair: quality(pair[1]), default=None)


def labelled_extras(http: Http, scorer: PhotoScorer, label: str, taxon_id: int | None,
                    chosen: list[dict], skip: list[str] | None = None) -> list[dict]:
    """A female and a juvenile to add after the ``chosen`` photos, where a clear one exists.

    A second one of either is not added. They come last: the first photo is the one on the cards.
    ``skip`` holds the pages of photos that a person found wrong or useless.
    """
    if not taxon_id or not chosen:
        return []
    used = {photo.get("page") for photo in chosen} | set(skip or [])
    wanted = []
    if not any(p.get("sex") == "female" and not p.get("life_stage") for p in chosen):
        wanted.append(FEMALE)
    if not any(p.get("life_stage") for p in chosen):
        wanted.append(JUVENILE)
    out = []
    for annotation in wanted:
        pool = [p for p in labelled_photos(http, taxon_id, annotation) if p["page"] not in used]
        scored: list[tuple[dict, dict]] = []
        best = None
        for i in range(0, min(len(pool), MAX_LABELLED), 4):
            scored += scorer.score(pool[i : min(i + 4, MAX_LABELLED)], label)
            best = best_labelled(scored)
            if best and quality(best[1]) >= GOOD_ENOUGH:
                break
        if best:
            used.add(best[0]["page"])
            out.append(best[0])
    return out


def lead_with(chosen: list[dict], page: str | None) -> list[dict]:
    """Moves the photo with this page to the front. Without such a photo nothing changes."""
    return sorted(chosen, key=lambda photo: not page or photo.get("page") != page)


def most_visible(scored: list[tuple[dict, dict]]) -> list[dict]:
    """Fallback when the model can't confirm the species in any photo: the clearest bird."""
    seen = [pair for pair in scored if pair[1].get("visible", 0) > 0]
    return [max(seen, key=lambda pair: pair[1]["visible"])[0]] if seen else []


def _photographer(credit: str | None) -> str:
    """"(c) Jane Doe, some rights reserved (CC BY)" -> "jane doe"."""
    text = re.sub(r"^\(c\)\s*", "", (credit or "").strip(), flags=re.I)
    return text.split(",", 1)[0].strip().lower()


def finish(photo: dict) -> dict:
    """The record shape. ``sex`` and ``life_stage`` come from the iNaturalist annotations."""
    return {
        "url": photo["url"],
        "thumb_url": thumb_url(photo),
        "page": photo.get("page"),
        "license": photo.get("license"),
        # Public-domain files may have no author on record; credit the source instead.
        "credit": photo.get("credit") or f"Public domain, via {photo.get('source')}",
        "source": photo.get("source"),
        "sex": photo.get("sex"),  # "male", "female" or None
        "life_stage": photo.get("life_stage"),  # "juvenile" or None
    }
