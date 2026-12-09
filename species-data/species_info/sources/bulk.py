"""Bulk datasets downloaded once and joined locally: eBird taxonomy, AVONET, Callaghan 2021,
USGS Breeding Bird Survey trends and the Amniote life-history database.

Each loader exposes ``lookup(scientific_names, common_name)`` that tries every candidate
scientific name first and then falls back to the English name.
"""

from __future__ import annotations

import csv
import io
import json
import zipfile
from pathlib import Path

from species_info.http import Http
from species_info.names import norm_common, norm_scientific

SOURCES = {
    "ebird": {
        "name": "eBird/Clements taxonomy (Cornell Lab of Ornithology)",
        "url": "https://api.ebird.org/v2/ref/taxonomy/ebird",
        "license": "Free to use with attribution (eBird API terms)",
    },
    "avonet": {
        "name": "AVONET (Tobias et al. 2022, Ecology Letters 25:581-597)",
        "url": "https://doi.org/10.6084/m9.figshare.16586228",
        "license": "CC BY 4.0",
    },
    "callaghan": {
        "name": "Global abundance estimates for 9,700 bird species (Callaghan et al. 2021, PNAS)",
        "url": "https://doi.org/10.5281/zenodo.4723365",
        "license": "CC BY 4.0",
    },
    "bbs": {
        "name": "North American Breeding Bird Survey, Analysis Results 1966-2023 (USGS)",
        "url": "https://www.sciencebase.gov/catalog/item/67aba702d34e329fb20457b1",
        "license": "CC0 1.0 (US public domain)",
    },
    "amniote": {
        "name": "Amniote life-history database (Myhrvold et al. 2015, Ecology 96:3109)",
        "url": "https://doi.org/10.6084/m9.figshare.3563457",
        "license": "CC0 1.0",
    },
}

EBIRD_URL = "https://api.ebird.org/v2/ref/taxonomy/ebird?fmt=json&cat=species"
AVONET_URL = "https://ndownloader.figshare.com/files/34480856"
CALLAGHAN_URL = "https://zenodo.org/api/records/4723365/files/Tables.zip/content"
BBS_URL = (
    "https://www.sciencebase.gov/catalog/file/get/67aba702d34e329fb20457b1"
    "?f=__disk__f6%2F7c%2F11%2Ff67c1111c30001389dcda72c06f37182cf398ac2"
)
AMNIOTE_URL = "https://ndownloader.figshare.com/files/8067269"


def _num(value) -> float | None:
    """Parse a numeric cell; 'NA', '', -999 and friends become None."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        out = float(value)
    else:
        text = str(value).strip()
        if text in ("", "NA", "N/A", "-999"):
            return None
        try:
            out = float(text)
        except ValueError:
            return None
    return None if out == -999 else out


def _str(value) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return None if text in ("", "NA") else text


class _Index:
    """Rows indexed by scientific name and by normalised English name."""

    def __init__(self):
        self.by_sci: dict[str, dict] = {}
        self.by_common: dict[str, dict] = {}

    def add(self, sci: str | None, common: str | None, row: dict) -> None:
        if sci:
            self.by_sci.setdefault(norm_scientific(sci), row)
        if common:
            self.by_common.setdefault(norm_common(common), row)

    def lookup(self, sci_names: list[str], common: str | None = None) -> dict | None:
        for sci in sci_names:
            row = self.by_sci.get(norm_scientific(sci))
            if row is not None:
                return row
        if common:
            return self.by_common.get(norm_common(common))
        return None


# --- eBird taxonomy ---------------------------------------------------------------------------


class EBirdTaxonomy(_Index):
    def __init__(self, http: Http):
        super().__init__()
        rows = json.loads(http.download(EBIRD_URL, "ebird_taxonomy.json").read_text("utf-8"))
        for row in rows:
            self.add(row.get("sciName"), row.get("comName"), row)


# --- AVONET -----------------------------------------------------------------------------------

HABITAT_DENSITY = {1: "dense", 2: "semi-open", 3: "open"}
MIGRATION = {1: "sedentary", 2: "partial", 3: "migratory"}


def _read_avonet(xlsx: Path) -> dict:
    """Convert the 21 MB workbook into the three tables we need (slow, so cached as JSON)."""
    import openpyxl

    wb = openpyxl.load_workbook(xlsx, read_only=True)

    def table(sheet: str) -> list[dict]:
        rows = wb[sheet].iter_rows(values_only=True)
        header = [h for h in next(rows) if h is not None]
        return [dict(zip(header, r, strict=False)) for r in rows if r and r[0] is not None]

    ebird = table("AVONET2_eBird")
    birdlife = {r["Species1"]: r for r in table("AVONET1_BirdLife")}
    crosswalk: dict[str, list[str]] = {}
    for r in table("BirdLife-eBird crosswalk"):
        if r.get("Species1") and r.get("Species2"):
            crosswalk.setdefault(r["Species2"], []).append(r["Species1"])
    return {"ebird": ebird, "birdlife": birdlife, "crosswalk": crosswalk}


class Avonet(_Index):
    """AVONET traits (eBird-taxonomy sheet) plus range data from the BirdLife sheet."""

    def __init__(self, http: Http):
        super().__init__()
        cached = http.cache_dir / "downloads" / "avonet_parsed.json"
        if cached.exists():
            data = json.loads(cached.read_text("utf-8"))
        else:
            xlsx = http.download(AVONET_URL, "avonet.xlsx")
            print("  parsing AVONET workbook (about a minute, once) ...", flush=True)
            data = _read_avonet(xlsx)
            cached.write_text(json.dumps(data, default=str), encoding="utf-8")
        self.birdlife: dict[str, dict] = data["birdlife"]
        self.crosswalk: dict[str, list[str]] = data["crosswalk"]
        for row in data["ebird"]:
            self.add(row["Species2"], None, row)
        for name, row in self.birdlife.items():  # fallback for names only BirdLife uses
            self.by_sci.setdefault(norm_scientific(name), {**row, "Species2": None})

    def range_row(self, row: dict) -> dict | None:
        """BirdLife row holding range size and latitudes for an eBird-sheet row."""
        if "Range.Size" in row and row.get("Species2") is None:
            return row
        names = self.crosswalk.get(row["Species2"], [])
        rows = [self.birdlife[n] for n in names if n in self.birdlife]
        if not rows:
            return None
        for r in rows:
            if r["Species1"] == row["Species2"]:
                return r
        return max(rows, key=lambda r: _num(r.get("Range.Size")) or 0)

    @staticmethod
    def fields(row: dict, range_row: dict | None) -> dict:
        rr = range_row or {}
        density = _num(row.get("Habitat.Density"))
        migration = _num(row.get("Migration"))
        return {
            "name": row.get("Species2") or row.get("Species1"),
            "family": _str(row.get("Family2") or row.get("Family1")),
            "order": _str(row.get("Order2") or row.get("Order1")),
            "avibase_id": _str(row.get("Avibase.ID2") or row.get("Avibase.ID1")),
            "mass_g": _num(row.get("Mass")),
            "wing_length_mm": _num(row.get("Wing.Length")),
            "tail_length_mm": _num(row.get("Tail.Length")),
            "beak_length_mm": _num(row.get("Beak.Length_Culmen")),
            "tarsus_length_mm": _num(row.get("Tarsus.Length")),
            "hand_wing_index": _num(row.get("Hand-Wing.Index")),
            "habitat": _str(row.get("Habitat")),
            "habitat_density": HABITAT_DENSITY.get(int(density)) if density else None,
            "migration": MIGRATION.get(int(migration)) if migration else None,
            "trophic_level": _str(row.get("Trophic.Level")),
            "trophic_niche": _str(row.get("Trophic.Niche")),
            "lifestyle": _str(row.get("Primary.Lifestyle")),
            "traits_inferred": _str(row.get("Inference")) == "YES",
            "range_size_km2": _num(rr.get("Range.Size")),
            "centroid_lat": _num(rr.get("Centroid.Latitude")),
            "centroid_lon": _num(rr.get("Centroid.Longitude")),
            "min_lat": _num(rr.get("Min.Latitude")),
            "max_lat": _num(rr.get("Max.Latitude")),
        }


# --- Callaghan et al. 2021 ---------------------------------------------------------------------


class Callaghan(_Index):
    def __init__(self, http: Http):
        super().__init__()
        path = http.download(CALLAGHAN_URL, "callaghan_tables.zip")
        with zipfile.ZipFile(path) as zf:
            member = next(n for n in zf.namelist() if n.endswith("all_species_summary_table.csv"))
            text = zf.read(member).decode("utf-8-sig")
        for row in csv.DictReader(io.StringIO(text)):
            self.add(row["Scientific name"], row["Common name"], row)

    @staticmethod
    def fields(row: dict) -> dict:
        return {
            "estimate": _num(row.get("Abundance estimate")),
            "ci95_low": _num(row.get("95% Lower CI")),
            "ci95_high": _num(row.get("95% Upper CI")),
        }


# --- Breeding Bird Survey ----------------------------------------------------------------------


class BreedingBirdSurvey:
    """Survey-wide (US + Canada core area) BBS trends, keyed by English name (BBS has no
    scientific names)."""

    REGION = "SU1"

    def __init__(self, http: Http):
        path = http.download(BBS_URL, "bbs_core_trends_1966-2023.csv")
        self.by_common: dict[str, dict] = {}
        with open(path, encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                if row["Region"] != self.REGION:
                    continue
                name = row["Species"]
                if name.endswith(" (all forms)"):  # e.g. "Mallard (all forms)" wins
                    self.by_common[norm_common(name.removesuffix(" (all forms)"))] = row
                elif "(" not in name:  # skip subspecies groups like "(Myrtle Warbler)"
                    self.by_common.setdefault(norm_common(name), row)

    def lookup(self, common_names: list[str | None]) -> dict | None:
        for name in common_names:
            row = self.by_common.get(norm_common(name))
            if row:
                return row
        return None

    @staticmethod
    def fields(row: dict) -> dict:
        trend, low, high = (_num(row.get(k)) for k in ("Trend", "2.5%CI", "97.5%CI"))
        label = None
        if trend is not None and low is not None and high is not None:
            label = "increasing" if low > 0 else "decreasing" if high < 0 else "stable"
        n_routes = _num(row.get("N Routes"))
        return {
            "label": label,
            "pct_per_year": trend,
            "ci95": {"low": low, "high": high},
            "period": row.get("Years"),
            "region": row.get("Region Name"),
            "n_routes": int(n_routes) if n_routes is not None else None,
            # BBS flags low-confidence trends (sample size, precision, abundance) with R/Y codes.
            "reliability_flags": {
                "credibility": row.get("Credibility Code") or None,
                "sample_size": row.get("Sample Size Code") or None,
                "precision": row.get("Precision Code") or None,
                "abundance": row.get("Abundance Code") or None,
            },
        }


# --- Amniote life-history database ------------------------------------------------------------


class Amniote(_Index):
    def __init__(self, http: Http):
        super().__init__()
        path = http.download(AMNIOTE_URL, "amniote_archive.zip")
        with zipfile.ZipFile(path) as zf:
            text = zf.read("Data_Files/Amniote_Database_Aug_2015.csv").decode("utf-8", "replace")
        for row in csv.DictReader(io.StringIO(text)):
            if row["class"] == "Aves":
                self.add(f"{row['genus']} {row['species']}", row.get("common_name"), row)

    @staticmethod
    def fields(row: dict) -> dict:
        return {
            "clutch_size": _num(row.get("litter_or_clutch_size_n")),
            "clutches_per_year": _num(row.get("litters_or_clutches_per_y")),
            "egg_mass_g": _num(row.get("egg_mass_g")),
            "incubation_days": _num(row.get("incubation_d")),
            "fledging_days": _num(row.get("fledging_age_d")),
            "max_lifespan_years": _num(row.get("maximum_longevity_y")),
        }
