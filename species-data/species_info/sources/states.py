"""Which species live in which US state or Canadian province: `state_counts.json`.

    python -m species_info.sources.states

Counts research-grade iNaturalist observations per state (about 8 minutes at one request a
second; answers are cached). A species with only a few reports is a stray and is left out.
"""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

from species_info.http import Http
from species_info.sources.web import INAT_OBSERVATIONS

ROOT = Path(__file__).resolve().parents[2]
STATE_COUNTS = ROOT / "state_counts.json"
INAT_PLACES = "https://api.inaturalist.org/v1/places/autocomplete"

MIN_REPORTS = 8  # and at least this share of all bird reports from the state:
MIN_SHARE = 3e-5

COUNTRIES = {1: "United States", 6712: "Canada"}  # iNaturalist place ids
STATES = {
    1: (
        "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|"
        "DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|"
        "KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|"
        "MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|"
        "NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|"
        "ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|"
        "SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|"
        "WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming"
    ),
    6712: (
        "AB Alberta|BC British Columbia|MB Manitoba|NB New Brunswick|"
        "NL Newfoundland and Labrador|NT Northwest Territories|NS Nova Scotia|NU Nunavut|"
        "ON Ontario|PE Prince Edward Island|QC Quebec|SK Saskatchewan|YT Yukon"
    ),
}


def place_id(http: Http, country: int, name: str) -> int:
    """The iNaturalist id of a state or province (admin level 10 inside the country)."""
    found = http.get_json(INAT_PLACES, {"q": name, "per_page": 30})["results"]
    for place in found:
        if (
            place.get("admin_level") == 10
            and country in (place.get("ancestor_place_ids") or [])
            and place["name"].replace("é", "e") == name
        ):
            return place["id"]
    raise LookupError(f"iNaturalist has no place called {name}")


def reports(http: Http, place: int) -> dict[str, int]:
    """iNaturalist taxon id -> number of research-grade observations in the place."""
    counts: dict[str, int] = {}
    page = 1
    while True:
        data = http.get_json(
            f"{INAT_OBSERVATIONS}/species_counts",
            {"iconic_taxa": "Aves", "quality_grade": "research", "place_id": place,
             "per_page": 500, "page": page},
        )
        counts |= {str(r["taxon"]["id"]): r["count"] for r in data["results"]}
        if page * 500 >= data["total_results"] or not data["results"]:
            return counts
        page += 1


def residents(counts: dict[str, int]) -> dict[str, int]:
    """Without the strays."""
    least = max(MIN_REPORTS, MIN_SHARE * sum(counts.values()))
    return {taxon: n for taxon, n in counts.items() if n >= least}


def by_taxon(state_counts: dict[str, dict[str, int]]) -> dict[str, dict[str, int]]:
    """{"OH": {taxon: n}} -> {taxon: {"OH": n}}"""
    out: dict[str, dict[str, int]] = {}
    for state in sorted(state_counts):
        for taxon, n in state_counts[state].items():
            out.setdefault(taxon, {})[state] = n
    return out


def load(path: Path = STATE_COUNTS) -> dict[str, dict[str, int]]:
    """Taxon id -> {state: reports}; empty when the file was never built."""
    if not path.exists():
        return {}
    return by_taxon(json.loads(path.read_text(encoding="utf-8"))["states"])


def save(states: dict[str, dict[str, int]], path: Path = STATE_COUNTS) -> None:
    doc = {
        "source": "Research-grade bird observations per state, iNaturalist API",
        "built": dt.date.today().isoformat(),
        "states": states,
    }
    path.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")


def main() -> None:
    http = Http(ROOT / ".cache")
    states = {}
    for country, listing in STATES.items():
        for entry in listing.split("|"):
            code, name = entry.split(" ", 1)
            states[code] = residents(reports(http, place_id(http, country, name)))
            print(f"{name}: {len(states[code])} species", flush=True)
    save(states)


if __name__ == "__main__":
    main()
