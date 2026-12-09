"""Download research-grade bird photos from iNaturalist.

Observers are split into train / val / test buckets by a hash of their login, so no
photographer appears in two buckets. Train and val photos go to
data/raw/inat/{train,val}/<Genus_species>/ (and are cropped and deleted right away when
`fetch.crop_after_download` is set, see `prepare.py`). Full-resolution candidates for the
field-like test set go to `paths.TEST_CANDIDATES` via `fetch_test_candidates`.

Every downloaded photo is listed in `paths.MANIFEST` (the raw user login is never stored), so
the dataset can be regenerated. `focus=True` downloads extra photos only for the look-alike
species listed in outputs/focus_species.json (written by `birdclf batch`).
"""

import csv
import hashlib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import NamedTuple

from birdclf import paths
from birdclf.training import prepare

API = "https://api.inaturalist.org/v1"
HEADERS = {"User-Agent": "personal-bird-classifier"}
PAGE_SIZE = 200  # the API returns at most 200 observations per page
MAX_PAGES = 12  # per species; enough for 80 test candidates or 400 train/val photos
API_RETRIES = 7  # backoff 5, 10, 20, 40, 80, 160 s: rides out a few minutes of outage
PHOTO_RETRIES = 6  # backoff 2, 4, 8, 16, 32 s: survives the network coming back after sleep
MANIFEST_FIELDS = ["split", "species", "obs_id", "photo_id", "user_hash", "license", "url"]
_SIZE_TOKEN = re.compile(r"/(square|small|medium|large|original)\.(jpg|jpeg|png)$", re.IGNORECASE)


class Photo(NamedTuple):
    split: str
    species: str  # Genus_species
    obs_id: int
    photo_id: int
    user_hash: str
    license: str
    url: str

    @property
    def stem(self) -> str:
        return f"{self.obs_id}_{self.photo_id}"

    @property
    def dest(self) -> Path:
        folder = paths.TEST_CANDIDATES if self.split == "test" else paths.INAT_DATA / self.split
        return folder / self.species / f"{self.stem}.jpg"


class INat:
    def __init__(self, filters: dict):
        import requests

        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        self.filters = filters

    def get(self, path: str, **params) -> dict:
        """One API call, retried with backoff on dropped connections, 429 and 5xx errors."""
        import requests

        for attempt in range(API_RETRIES):
            try:
                r = self.session.get(f"{API}/{path}", params={**self.filters, **params}, timeout=60)
                if r.status_code == 429 or r.status_code >= 500:
                    raise requests.HTTPError(f"HTTP {r.status_code}", response=r)
                r.raise_for_status()  # other 4xx: a bad request, retrying won't help
                time.sleep(1)  # stay at roughly 1 API call per second
                return r.json()
            except (requests.ConnectionError, requests.Timeout, requests.HTTPError) as e:
                status = getattr(e.response, "status_code", None)
                retryable = status is None or status == 429 or status >= 500
                if not retryable or attempt == API_RETRIES - 1:
                    raise
                wait = min(5 * 2**attempt, 300)
                print(f"iNat API error ({e}); retrying in {wait}s")
                time.sleep(wait)
        raise AssertionError("unreachable")

    def download(self, photo: Photo) -> bool:
        """Fetch one photo to its destination; return whether the file exists afterwards."""
        dest = photo.dest
        if dest.exists():
            return True
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(".part")
        for attempt in range(PHOTO_RETRIES):
            try:
                r = self.session.get(photo.url, timeout=60)
                r.raise_for_status()
                tmp.write_bytes(r.content)
                tmp.replace(dest)
                return True
            except Exception as e:
                if attempt == PHOTO_RETRIES - 1:
                    print("skip", dest.name, e)
                else:
                    time.sleep(2 ** (attempt + 1))
        return False


def make_client(cfg: dict) -> INat:
    c = cfg["fetch"]
    return INat(
        dict(
            place_id=c["place_id"],
            iconic_taxa="Aves",
            quality_grade="research",
            photo_license=c["photo_license"],
            verifiable="true",
            photos="true",
        )
    )


def user_hash(user: str) -> str:
    return hashlib.md5(user.encode()).hexdigest()


def split_for(user: str, val_percent: int = 12, test_percent: int = 13) -> str:
    """Observer bucket: the first `val_percent` of hash space is val, the next is test."""
    h = int(user_hash(user), 16) % 100
    if h < val_percent:
        return "val"
    return "test" if h < val_percent + test_percent else "train"


def photo_url(url: str, size: str) -> str:
    """iNaturalist photo URL at another size (square, small, medium, large or original)."""
    return _SIZE_TOKEN.sub(lambda m: f"/{size}.{m.group(2)}", url)


def species_list(inat: INat, min_obs: int) -> tuple[list[tuple[int, str]], dict[str, str]]:
    species, common, page = [], {}, 1
    while True:
        d = inat.get("observations/species_counts", per_page=500, page=page)
        for x in d["results"]:
            t = x["taxon"]
            if t.get("rank") == "species" and x["count"] >= min_obs:
                species.append((t["id"], t["name"]))
                common[t["name"].replace(" ", "_")] = t.get("preferred_common_name", "")
        if not d["results"] or page * 500 >= d["total_results"]:
            break
        page += 1
    return species, common


def collect_photos(
    inat: INat,
    taxon_id: int,
    name: str,
    cfg: dict,
    quota: int,
    test_quota: int,
    splits: tuple[str, ...] = ("train", "val"),
    have: set[str] = frozenset(),
    query: dict | None = None,
) -> list[Photo]:
    """Page through a taxon's observations once and bucket photos by observer.

    Only photos whose license is in `fetch.photo_license` are used. Train/val take the first
    such photo of each observation until `quota` of them are found in
    total (photos whose stem is in `have` count but are not returned again). Test takes every
    photo of each test-bucket observation until `test_quota` is reached. Stops early once both
    quotas are met or the results run out. `query` adds API filters (e.g. `created_d1`).
    """
    c = cfg["fetch"]
    licenses = {x.strip().lower() for x in c["photo_license"].split(",")}
    species = name.replace(" ", "_")
    found: list[Photo] = []
    n_trainval = n_test = 0
    for page in range(1, MAX_PAGES + 1):
        d = inat.get(
            "observations", taxon_id=taxon_id, per_page=PAGE_SIZE, page=page, **(query or {})
        )
        for obs in d["results"]:
            login = (obs.get("user") or {}).get("login")
            # the API only guarantees one matching photo per observation, so check each
            ok = [
                p
                for p in obs.get("photos") or []
                if (p.get("license_code") or "").lower() in licenses
            ]
            if not login or not ok:
                continue
            split = split_for(login, c["val_percent"], c["test_percent"])
            if split == "test":
                photos, size = ok, c["test_photo_size"]
                if n_test >= test_quota:
                    continue
            elif split in splits and n_trainval < quota:
                photos, size = ok[:1], c["photo_size"]
            else:
                continue
            for p in photos:
                if split == "test" and n_test >= test_quota:
                    break
                photo = Photo(
                    split,
                    species,
                    obs["id"],
                    p["id"],
                    user_hash(login),
                    p.get("license_code") or "",
                    photo_url(p["url"], size),
                )
                if split == "test":
                    n_test += 1
                else:
                    n_trainval += 1
                if split == "test" or photo.stem not in have:
                    found.append(photo)
        if len(d["results"]) < PAGE_SIZE or (n_trainval >= quota and n_test >= test_quota):
            break
    return found


def _download_all(inat: INat, photos: list[Photo], workers: int) -> list[Photo]:
    """Download in threads; return the photos that are on disk afterwards."""
    with ThreadPoolExecutor(max_workers=workers) as pool:
        ok = list(pool.map(inat.download, photos))
    return [p for p, good in zip(photos, ok, strict=True) if good]


def _ensure_manifest() -> None:
    """Make sure the manifest has a header; a legacy 3-column file is set aside first."""
    m = paths.MANIFEST
    if m.exists():
        with m.open(encoding="utf-8") as f:
            first = f.readline().rstrip("\n").split("\t")
        if first == MANIFEST_FIELDS:
            return
        m.replace(m.with_name("manifest_legacy.tsv"))
    m.parent.mkdir(parents=True, exist_ok=True)
    with m.open("w", encoding="utf-8", newline="") as f:
        csv.writer(f, delimiter="\t", lineterminator="\n").writerow(MANIFEST_FIELDS)


def _append_manifest(photos: list[Photo]) -> None:
    _ensure_manifest()
    with paths.MANIFEST.open("a", encoding="utf-8", newline="") as f:
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        for p in photos:
            w.writerow([p.split, p.species, p.obs_id, p.photo_id, p.user_hash, p.license, p.url])


def _manifest_species() -> set[str]:
    """Species whose train/val download finished (rows are written after the downloads)."""
    if not paths.MANIFEST.exists():
        return set()
    with paths.MANIFEST.open(encoding="utf-8", newline="") as f:
        rows = csv.DictReader(f, delimiter="\t")
        return {r["species"] for r in rows if r.get("split") in ("train", "val")}


def fetch_test_candidates(inat: INat, taxon_id: int, name: str, cfg: dict) -> list[Path]:
    """Download full-resolution test-bucket photos of one species; return their paths.

    Takes ALL photos of each test-bucket observation, up to
    `fetch.test_candidates_per_species`, into TEST_CANDIDATES/<Genus_species>/.
    """
    c = cfg["fetch"]
    # Only observations uploaded after iNat2021 was collected, so a backbone pretrained on
    # iNat2021 (EVA02) can't have seen the test photos.
    after = c.get("test_created_after")
    photos = collect_photos(
        inat,
        taxon_id,
        name,
        cfg,
        quota=0,
        test_quota=c["test_candidates_per_species"],
        query={"created_d1": after} if after else None,
    )
    done = _download_all(inat, photos, c["workers"])
    _append_manifest(done)
    return [p.dest for p in done]


def run(cfg: dict, focus: bool = False, limit: int | None = None, splits=("train", "val")) -> None:
    """Download train/val photos for every species (resumable; see module docstring)."""
    c = cfg["fetch"]
    inat = make_client(cfg)
    species, common = species_list(inat, c["min_obs"])
    per_species = c["per_species"]

    if focus:
        if not paths.FOCUS_SPECIES.exists():
            raise SystemExit(f"{paths.FOCUS_SPECIES} not found -- run `birdclf batch` first.")
        wanted = set(json.loads(paths.FOCUS_SPECIES.read_text(encoding="utf-8")))
        species = [s for s in species if s[1].replace(" ", "_") in wanted]
        per_species = c["focus_per_species"]
    if limit:
        species = species[:limit]
    print(f"{len(species)} species, up to {per_species} photos each")

    paths.INAT_DATA.mkdir(parents=True, exist_ok=True)
    names = {}
    if paths.COMMON_NAMES.exists():
        names = json.loads(paths.COMMON_NAMES.read_text(encoding="utf-8"))
    names.update({n.replace(" ", "_"): common.get(n.replace(" ", "_"), "") for _, n in species})
    paths.COMMON_NAMES.write_text(json.dumps(names, indent=1, ensure_ascii=False), encoding="utf-8")

    crop = c.get("crop_after_download", False)
    cropped: dict[str, set[str]] = {}  # species -> photos already in crops.tsv
    for r in prepare.load_crop_rows():
        cropped.setdefault(r["species"], set()).add(r["photo"])
    finished = set(cropped) | _manifest_species()

    for i, (taxon_id, name) in enumerate(species, 1):
        folder = name.replace(" ", "_")
        if focus or folder not in finished:
            have = set(cropped.get(folder, ()))
            for split in splits:
                have.update(f.stem for f in (paths.INAT_DATA / split / folder).glob("*.jpg"))
            photos = collect_photos(inat, taxon_id, name, cfg, per_species, 0, tuple(splits), have)
            _append_manifest(_download_all(inat, photos, c["workers"]))
        if crop:
            for split in splits:
                d = paths.INAT_DATA / split / folder
                if d.is_dir():
                    prepare.prepare_species(d, split, cfg, cropped.get(folder, set()))
        print(f"[{i}/{len(species)}] {name}")
