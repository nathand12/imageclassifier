"""Join every source into one record per classifier species and write the output files."""

from __future__ import annotations

import datetime as dt
import json
from collections import Counter
from pathlib import Path

from species_info import photos
from species_info import text as tx
from species_info.http import Http
from species_info.names import label_to_scientific
from species_info.sources import bulk, states, web

SCHEMA_VERSION = "1.0"
ALL_SOURCES = {**bulk.SOURCES, **web.SOURCES}

# Fields produced by text heuristics over Wikipedia prose rather than copied from a dataset.
DERIVED_FIELDS = [
    "size.length_cm",
    "size.wingspan_cm",
    "size.size_class",
    "appearance.colors",
    "appearance.plumage",
    "appearance.sexually_dimorphic",
    "appearance.field_marks",
    "habitat.description",
    "range.summary",
    "ecology.diet_notes",
    "population.trend.label",
]


def size_class(mass_g: float | None) -> str | None:
    if mass_g is None:
        return None
    for limit, name in ((15, "very small"), (50, "small"), (250, "medium"), (1500, "large")):
        if mass_g < limit:
            return name
    return "very large"


def plausible_length(length_cm: dict | None, mass_g: float | None) -> bool:
    """Reject a parsed body length that is far too short for the bird's mass.

    Length / mass^(1/3) is about 4-8 for birds (higher for long tails and necks). Below 3.2 the
    number almost always came from a bill, tarsus or wing chord, e.g. a 340 g teal at 17 cm.
    """
    if not length_cm or not mass_g:
        return True
    mid = (length_cm["min"] + length_cm["max"]) / 2
    return mid / mass_g ** (1 / 3) >= 3.2


def _round(value: float | None, digits: int = 1):
    if value is None:
        return None
    out = round(value, digits)
    return int(out) if digits == 0 else out


def _dedupe(names) -> list[str]:
    out: list[str] = []
    for n in names:
        if n and n not in out:
            out.append(n)
    return out


class Builder:
    def __init__(self, http: Http, overrides: dict[str, dict], common_names: dict[str, str],
                 scorer: photos.PhotoScorer | None = None):
        self.http = http
        self.scorer = scorer
        self.overrides = overrides
        self.common_names = common_names
        print("Loading bulk datasets ...", flush=True)
        self.ebird = bulk.EBirdTaxonomy(http)
        self.avonet = bulk.Avonet(http)
        self.callaghan = bulk.Callaghan(http)
        self.bbs = bulk.BreedingBirdSurvey(http)
        self.amniote = bulk.Amniote(http)
        self.states = states.load()

    def _common_guess(self, label: str) -> str | None:
        """English name before iNaturalist is consulted: eBird's, else the classifier's."""
        ebird = self.ebird.lookup([label_to_scientific(label)], self.common_names.get(label))
        return (ebird or {}).get("comName") or self.common_names.get(label)

    # -- per-source lookups ------------------------------------------------------------------

    def fetch_web(self, labels: list[str]) -> dict[str, dict]:
        """iNaturalist + Wikidata + Wikipedia + Commons for every label (cached on disk)."""
        found: dict[str, dict] = {label: {} for label in labels}
        print(f"iNaturalist taxa for {len(labels)} species (~1 request/s) ...", flush=True)
        for i, label in enumerate(labels, 1):
            sci = self.overrides.get(label, {}).get("inaturalist") or label_to_scientific(label)
            taxon = web.inat_taxon(self.http, sci, self._common_guess(label))
            found[label]["inat"] = web.inat_fields(taxon) if taxon else None
            if i % 50 == 0 or i == len(labels):
                print(f"  {i}/{len(labels)}", flush=True)

        print("Wikidata ...", flush=True)
        names = {
            label: _dedupe([label_to_scientific(label), (found[label]["inat"] or {}).get("name")])
            for label in labels
        }
        wikidata = web.wikidata_lookup(self.http, [n for ns in names.values() for n in ns])
        for label in labels:
            hits = [wikidata[n] for n in names[label] if n in wikidata]
            found[label]["wikidata"] = hits[0] if hits else None

        print("Wikipedia articles ...", flush=True)
        for i, label in enumerate(labels, 1):
            wd = found[label]["wikidata"] or {}
            inat = found[label]["inat"] or {}
            titles = _dedupe([
                self.overrides.get(label, {}).get("wikipedia"),
                wd.get("enwiki_title"),
                web.wikipedia_title_from_url(inat.get("wikipedia_url")),
                label_to_scientific(label),
            ])
            article = None
            for title in titles:
                article = web.wikipedia_article(self.http, title)
                if article:
                    break
            found[label]["wikipedia"] = article
            if i % 100 == 0 or i == len(labels):
                print(f"  {i}/{len(labels)}", flush=True)

        self._pick_photos(labels, found)

        print("Commons range-map licenses ...", flush=True)
        files = [(found[label]["wikidata"] or {}).get("range_map_file") for label in labels]
        commons = web.commons_file_info(self.http, [f for f in files if f])
        for label in labels:
            file = (found[label]["wikidata"] or {}).get("range_map_file")
            found[label]["range_map"] = commons.get(file) if file else None
        return found

    def _pick_photos(self, labels: list[str], found: dict[str, dict]) -> None:
        """Clear, openly licensed, credited photos per species: found[label]["photos"].

        Up to four, then a labelled female and juvenile where the model finds a clear one.

        Candidates: top-voted research-grade iNaturalist observations (adults first), the
        taxon's curated photos, its default photo, then the Wikidata/Commons image. With a
        scorer (the model service) they are ranked by how clearly the model sees the species;
        without one they are kept in candidate order.
        """
        print("Photos with an open license ...", flush=True)

        def taxon_id(label):
            return (found[label]["inat"] or {}).get("id")

        curated = web.inat_taxon_photos(self.http, [taxon_id(lb) for lb in labels if taxon_id(lb)])
        files = {lb: (found[lb]["wikidata"] or {}).get("image_file") for lb in labels}
        commons = web.commons_file_info(self.http, [f for f in files.values() if f],
                                        thumb_width=500)

        stats = Counter()
        for i, label in enumerate(labels, 1):
            pick = commons.get(files[label]) if files[label] else None
            pool = photos.candidates(
                self.http, taxon_id(label), curated.get(taxon_id(label), []),
                (found[label]["inat"] or {}).get("photo"),
                {**pick, "source": "Wikimedia Commons"} if pick else None,
            )
            if self.scorer and pool:
                scored = self.scorer.score(pool, label)
                chosen = photos.choose(scored)
                if not chosen:
                    stats["species not confirmed by the model (kept the clearest bird)"] += 1
                    print(f"    model could not confirm {label}", flush=True)
                    chosen = photos.most_visible(scored) or pool[:1]
            else:
                chosen = pool[: photos.MAX_PHOTOS]
            override = self.overrides.get(label, {})
            chosen = photos.lead_with(chosen, override.get("photo_first"))
            if self.scorer:
                chosen += photos.labelled_extras(self.http, self.scorer, label, taxon_id(label),
                                                 chosen, override.get("photo_skip"))
            found[label]["photos"] = [photos.finish(p) for p in chosen]
            stats[f"{len(chosen)} photos"] += 1
            if i % 25 == 0 or i == len(labels):
                done = f", {self.scorer.classified} classified" if self.scorer else ""
                print(f"  {i}/{len(labels)}{done}", flush=True)
        for key, n in sorted(stats.items()):
            print(f"  {key}: {n}", flush=True)
        missing = [lb for lb in labels if not found[lb]["photos"]]
        if missing:
            print(f"  missing a photo: {', '.join(missing)}", flush=True)

    # -- assembly ----------------------------------------------------------------------------

    def record(self, label: str, webdata: dict) -> dict:
        ov = self.overrides.get(label, {})
        sci = label_to_scientific(label)
        inat = webdata.get("inat") or {}
        wd = webdata.get("wikidata") or {}
        article = webdata.get("wikipedia")
        common_guess = inat.get("common_name") or self.common_names.get(label)
        sci_names = _dedupe(
            [ov.get("scientific_name"), sci, inat.get("name"), *ov.get("former_names", [])]
        )

        ebird = self.ebird.lookup(_dedupe([ov.get("ebird"), *sci_names]), common_guess)
        if ebird:
            sci_names = _dedupe([*sci_names, ebird["sciName"]])
        # A recently split species falls back to its parent's AVONET traits (noted in meta).
        avonet_row = self.avonet.lookup(
            _dedupe([ov.get("avonet"), *sci_names, ov.get("split_from")])
        )
        av = bulk.Avonet.fields(avonet_row, self.avonet.range_row(avonet_row)) if avonet_row else {}
        common = (ebird or {}).get("comName") or common_guess
        call_row = self.callaghan.lookup(sci_names, common)
        pop = bulk.Callaghan.fields(call_row) if call_row else {}
        bbs_row = self.bbs.lookup(_dedupe([ov.get("bbs"), common, common_guess,
                                           self.common_names.get(label)]))
        trend = bulk.BreedingBirdSurvey.fields(bbs_row) if bbs_row else None
        amn_row = self.amniote.lookup(sci_names, common)
        life = bulk.Amniote.fields(amn_row) if amn_row else {}

        sections = tx.split_sections(article["text"]) if article else {}
        lead = sections.get("lead")
        desc = tx.pick_section(sections, tx.DESCRIPTION_KEYS)
        range_text = tx.pick_section(sections, tx.RANGE_KEYS)
        habitat_text = tx.pick_section(sections, tx.HABITAT_KEYS) or range_text
        diet_text = tx.pick_section(sections, tx.DIET_KEYS)
        appearance_text = desc or lead
        sizes = tx.size_ranges(desc) if desc else {"length_cm": None, "wingspan_cm": None}
        if lead and not sizes["length_cm"]:
            sizes["length_cm"] = tx.size_ranges(lead)["length_cm"]
        if lead and not sizes["wingspan_cm"]:
            sizes["wingspan_cm"] = tx.size_ranges(lead)["wingspan_cm"]
        if not plausible_length(sizes["length_cm"], av.get("mass_g")):
            sizes["length_cm"] = None
        range_summary = tx.first_sentences(range_text, 2)

        gallery = webdata.get("photos") or []
        photo = gallery[0] if gallery else None
        range_map = webdata.get("range_map")
        genus = sci.split(" ", 1)[0]

        rec = {
            "id": label.lower(),
            "label": label,
            "common_name": common,
            "scientific_name": sci,
            "taxonomy": {
                "order": (ebird or {}).get("order") or av.get("order"),
                "family": (ebird or {}).get("familySciName") or av.get("family"),
                "family_common": (ebird or {}).get("familyComName"),
                "genus": genus,
            },
            "external_ids": {
                "inaturalist_taxon": inat.get("id"),
                "ebird_code": (ebird or {}).get("speciesCode"),
                "banding_code": ((ebird or {}).get("bandingCodes") or [None])[0],
                "wikidata": wd.get("qid"),
                "avibase": av.get("avibase_id"),
            },
            "size": {
                "length_cm": sizes["length_cm"],
                "wingspan_cm": sizes["wingspan_cm"],
                "mass_g": _round(av.get("mass_g")),
                "wing_length_mm": _round(av.get("wing_length_mm")),
                "tail_length_mm": _round(av.get("tail_length_mm")),
                "beak_length_mm": _round(av.get("beak_length_mm")),
                "tarsus_length_mm": _round(av.get("tarsus_length_mm")),
                "hand_wing_index": _round(av.get("hand_wing_index")),
                "size_class": size_class(av.get("mass_g")),
                "measurements_inferred_from_relative": av.get("traits_inferred"),
            },
            "appearance": {
                "summary": tx.first_sentences(lead, 2),
                "colors": tx.colors(appearance_text),
                "plumage": tx.plumage(desc) if desc else None,
                "sexually_dimorphic": tx.sexually_dimorphic(desc),
                "field_marks": tx.field_marks(appearance_text),
            },
            "habitat": {
                "primary": av.get("habitat"),
                "density": av.get("habitat_density"),
                "description": tx.habitat_sentences(habitat_text, exclude=range_summary),
                "also": ov.get("habitat_also", []),
            },
            "range": {
                "summary": range_summary,
                "range_size_km2": _round(av.get("range_size_km2"), 0),
                "centroid": {"lat": av.get("centroid_lat"), "lon": av.get("centroid_lon")}
                if av.get("centroid_lat") is not None
                else None,
                "latitude": {"min": av.get("min_lat"), "max": av.get("max_lat")}
                if av.get("min_lat") is not None
                else None,
                "migration": av.get("migration"),
                "range_map": range_map,
                # State or province -> reports, only where the bird is regularly seen.
                "states": self.states.get(str(inat.get("id")), {}),
            },
            "ecology": {
                "diet": av.get("trophic_niche"),
                "trophic_level": av.get("trophic_level"),
                "diet_notes": tx.first_sentences(diet_text, 2),
                "lifestyle": av.get("lifestyle"),
                "clutch_size": _round(life.get("clutch_size")),
                "clutches_per_year": _round(life.get("clutches_per_year")),
                "egg_mass_g": _round(life.get("egg_mass_g")),
                "incubation_days": _round(life.get("incubation_days")),
                "fledging_days": _round(life.get("fledging_days")),
                "max_lifespan_years": _round(life.get("max_lifespan_years")),
            },
            "population": {
                "estimate": _round(pop.get("estimate"), 0),
                "estimate_ci95": {
                    "low": _round(pop.get("ci95_low"), 0),
                    "high": _round(pop.get("ci95_high"), 0),
                }
                if pop
                else None,
                "estimate_scope": "global" if pop else None,
                "trend": trend,
            },
            "conservation": {
                "iucn_status": wd.get("iucn_code"),
                "iucn_status_label": wd.get("iucn_label"),
            },
            "media": {
                "image_url": (photo or {}).get("url"),
                "image_page": (photo or {}).get("page"),
                "image_license": (photo or {}).get("license"),
                "image_credit": (photo or {}).get("credit"),
                "image_source": (photo or {}).get("source"),
                "photos": gallery,
            },
        }
        rec["sources"] = self._sources(rec, ebird, avonet_row, call_row, bbs_row, amn_row,
                                       inat, wd, article, gallery)
        notes = []
        if ov.get("split_from") and av.get("name") == ov["split_from"]:
            notes.append(
                f"Measurements, habitat and range are AVONET values for {ov['split_from']}, "
                "the species this one was split from after AVONET's 2021 taxonomy."
            )
        if bbs_row and "&" in bbs_row["Species"]:
            notes.append(f"BBS reports one combined trend for {bbs_row['Species']}.")
        rec["meta"] = {
            "schema_version": SCHEMA_VERSION,
            "notes": notes,
            "matched_names": {
                "ebird": (ebird or {}).get("sciName"),
                "avonet": av.get("name"),
                "callaghan": (call_row or {}).get("Scientific name"),
                "bbs": (bbs_row or {}).get("Species"),
                "amniote": f"{amn_row['genus']} {amn_row['species']}" if amn_row else None,
                "inaturalist": inat.get("name"),
                "wikipedia": (article or {}).get("title"),
            },
        }
        return rec

    @staticmethod
    def _sources(rec, ebird, avonet_row, call_row, bbs_row, amn_row, inat, wd, article, gallery):
        used = []

        def add(key, used_for, url=None, **extra):
            entry = {**ALL_SOURCES[key], "used_for": used_for}
            if url:
                entry["record_url"] = url
            entry.update(extra)
            used.append(entry)

        if ebird:
            add("ebird", ["common_name", "taxonomy", "external_ids.ebird_code"],
                f"https://ebird.org/species/{ebird['speciesCode']}")
        if avonet_row:
            add("avonet", ["size", "habitat.primary", "habitat.density", "range", "ecology.diet",
                           "ecology.trophic_level", "ecology.lifestyle"])
        if call_row:
            add("callaghan", ["population.estimate"])
        if bbs_row:
            add("bbs", ["population.trend"])
        if amn_row:
            add("amniote", ["ecology.clutch_size", "ecology.egg_mass_g", "ecology.incubation_days",
                            "ecology.fledging_days", "ecology.max_lifespan_years"])
        if inat:
            inat_photo = any(p.get("source") == "iNaturalist" for p in gallery)
            add("inaturalist",
                ["external_ids.inaturalist_taxon"] + (["media"] if inat_photo else []),
                f"https://www.inaturalist.org/taxa/{inat['id']}")
        if wd:
            commons_photo = any(p.get("source") == "Wikimedia Commons" for p in gallery)
            add("wikidata",
                ["conservation", "range.range_map"] + (["media"] if commons_photo else []),
                f"https://www.wikidata.org/wiki/{wd['qid']}")
        if article:
            add("wikipedia", ["appearance", "size.length_cm", "size.wingspan_cm",
                              "habitat.description", "range.summary", "ecology.diet_notes"],
                article["url"], revision=article["revision"])
        return used


# -- output ------------------------------------------------------------------------------------

COVERAGE_FIELDS = {
    "eBird taxonomy": lambda r: r["external_ids"]["ebird_code"],
    "iNaturalist taxon": lambda r: r["external_ids"]["inaturalist_taxon"],
    "Wikipedia article": lambda r: r["meta"]["matched_names"]["wikipedia"],
    "Mass (AVONET)": lambda r: r["size"]["mass_g"],
    "Habitat (AVONET)": lambda r: r["habitat"]["primary"],
    "Range size (AVONET)": lambda r: r["range"]["range_size_km2"],
    "Length (Wikipedia)": lambda r: r["size"]["length_cm"],
    "Wingspan (Wikipedia)": lambda r: r["size"]["wingspan_cm"],
    "Colors (Wikipedia)": lambda r: r["appearance"]["colors"],
    "Field marks (Wikipedia)": lambda r: r["appearance"]["field_marks"],
    "Male plumage text": lambda r: (r["appearance"]["plumage"] or {}).get("adult_male"),
    "Female plumage text": lambda r: (r["appearance"]["plumage"] or {}).get("adult_female"),
    "Range summary": lambda r: r["range"]["summary"],
    "Diet notes": lambda r: r["ecology"]["diet_notes"],
    "Population estimate (Callaghan)": lambda r: r["population"]["estimate"],
    "Population trend (BBS)": lambda r: r["population"]["trend"],
    "Clutch size (Amniote)": lambda r: r["ecology"]["clutch_size"],
    "Max lifespan (Amniote)": lambda r: r["ecology"]["max_lifespan_years"],
    "IUCN status (Wikidata)": lambda r: r["conservation"]["iucn_status"],
    "Range map (Commons)": lambda r: r["range"]["range_map"],
    "Photo, open license (iNaturalist or Commons)": lambda r: r["media"]["image_url"],
    "Two or more photos": lambda r: len(r["media"]["photos"]) >= 2,
}


def coverage_report(records: list[dict]) -> str:
    n = len(records)
    lines = [
        "# Species data coverage",
        "",
        f"Generated {dt.date.today().isoformat()} for {n} classifier species.",
        "Regenerate with `python -m species_info`.",
        "",
        "| Field | Species with data | % |",
        "|---|---:|---:|",
    ]
    missing: dict[str, list[str]] = {}
    for name, get in COVERAGE_FIELDS.items():
        have = [r for r in records if get(r)]
        lines.append(f"| {name} | {len(have)} | {100 * len(have) / max(n, 1):.0f}% |")
        missing[name] = sorted(r["label"] for r in records if not get(r))
    habitats = Counter(r["habitat"]["primary"] for r in records if r["habitat"]["primary"])
    lines += ["", "## AVONET primary habitat", "", "| Habitat | Species |", "|---|---:|"]
    lines += [f"| {h} | {c} |" for h, c in habitats.most_common()]
    lines += ["", "## Species missing a key source", "",
              "Add a name to `overrides.json` to fix a taxonomy mismatch.", ""]
    for name in ("eBird taxonomy", "Mass (AVONET)", "Wikipedia article",
                 "Population estimate (Callaghan)", "Population trend (BBS)"):
        labels = missing[name]
        lines.append(f"<details><summary>{name}: {len(labels)} missing</summary>\n")
        lines.append(", ".join(f"`{x}`" for x in labels) if labels else "None.")
        lines.append("\n</details>\n")
    return "\n".join(lines) + "\n"


def add_labelled_photos(path: Path, http: Http, scorer: photos.PhotoScorer,
                        overrides: dict) -> Counter:
    """Adds a female and a juvenile photo to the species in an existing species_info.json.

    Nothing else in the file changes. A second run finds the same photos and adds none.
    """
    doc = json.loads(path.read_text(encoding="utf-8"))
    stats = Counter()
    for i, record in enumerate(doc["species"], 1):
        gallery = record["media"]["photos"]
        for photo in gallery:
            photo.setdefault("life_stage", None)
        extras = photos.labelled_extras(http, scorer, record["label"],
                                        record["external_ids"].get("inaturalist_taxon"), gallery,
                                        overrides.get(record["label"], {}).get("photo_skip"))
        gallery += [photos.finish(p) for p in extras]
        stats[" and ".join(p["life_stage"] or p["sex"] for p in extras) or "nothing"] += 1
        if i % 50 == 0 or i == len(doc["species"]):
            print(f"  {i}/{len(doc['species'])} {dict(stats)}", flush=True)
    path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return stats


def write_outputs(records: list[dict], out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    doc = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": dt.date.today().isoformat(),
        "species_count": len(records),
        "sources": ALL_SOURCES,
        "derived_fields": DERIVED_FIELDS,
        "species": records,
    }
    path = out_dir / "species_info.json"
    path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out_dir / "coverage.md").write_text(coverage_report(records), encoding="utf-8")
    return path
