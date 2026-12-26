"""Build `assets/range_grid.json`: which species are recorded in which 5 x 5 degree square.

    python -m birdclf.training.range_grid <species_info.json> <cache folder>

Asks iNaturalist for research-grade bird counts, one request a second (about 10 minutes).
Answers are kept in the cache folder, so an interrupted run carries on where it stopped.
"""

import json
import sys
import time
from pathlib import Path

import requests

from birdclf.geo import GRID

API = "https://api.inaturalist.org/v1/observations/species_counts"
STEP = 5
LATS, LONS = range(15, 75, STEP), range(-180, -50, STEP)
PAGE = 500


def fetch_square(session: requests.Session, lat: int, lon: int) -> dict[str, int]:
    """iNaturalist taxon id -> number of records in one square."""
    counts, page = {}, 1
    while True:
        params = dict(
            iconic_taxa="Aves", quality_grade="research", per_page=PAGE, page=page,
            swlat=lat, swlng=lon, nelat=lat + STEP, nelng=lon + STEP,
        )  # fmt: skip
        for attempt in range(6):
            time.sleep(1 if attempt == 0 else 3 * 2**attempt)
            try:
                answer = session.get(API, params=params, timeout=60)
                answer.raise_for_status()
                break
            except requests.RequestException as e:
                print(f"retry {lat},{lon}: {e}")
        else:
            raise SystemExit("iNaturalist keeps failing; run again later to carry on")
        body = answer.json()
        counts |= {str(r["taxon"]["id"]): r["count"] for r in body["results"]}
        if page * PAGE >= body["total_results"] or not body["results"]:
            return counts
        page += 1


def build(species_file: Path, cache: Path) -> dict:
    species = json.loads(species_file.read_text(encoding="utf-8"))["species"]
    taxa = {
        str(s["external_ids"]["inaturalist_taxon"]): s["label"]
        for s in species
        if s["external_ids"]["inaturalist_taxon"]
    }
    labels = sorted(taxa.values())
    index = {label: i for i, label in enumerate(labels)}
    cache.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    session.headers["User-Agent"] = "birdclf-range-grid/1.0"
    squares = {}
    for lat in LATS:
        for lon in LONS:
            file = cache / f"{lat}_{lon}.json"
            if not file.exists():
                file.write_text(json.dumps(fetch_square(session, lat, lon)))
            counts = json.loads(file.read_text())
            if counts:
                squares[f"{lat},{lon}"] = {
                    "records": sum(counts.values()),
                    "species": sorted(index[taxa[t]] for t in counts if t in taxa),
                }
    return {
        "source": "iNaturalist research-grade observations, species counts per square",
        "built": time.strftime("%Y-%m-%d"),
        "step": STEP,
        "labels": labels,
        "squares": squares,
    }


if __name__ == "__main__":
    grid = build(Path(sys.argv[1]), Path(sys.argv[2]))
    GRID.parent.mkdir(exist_ok=True)
    GRID.write_text(json.dumps(grid, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{GRID}: {len(grid['squares'])} squares, {len(grid['labels'])} species")
