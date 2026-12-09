"""Per-species web APIs: iNaturalist, Wikidata, Wikipedia and Wikimedia Commons."""

from __future__ import annotations

import html
import re
from urllib.parse import unquote, urlparse

from species_info.http import Http
from species_info.names import norm_scientific

SOURCES = {
    "inaturalist": {
        "name": "iNaturalist taxa API",
        "url": "https://api.inaturalist.org/v1/docs/",
        "license": "Taxon data free to use; each photo carries its own license (see media)",
    },
    "wikidata": {
        "name": "Wikidata",
        "url": "https://www.wikidata.org/",
        "license": "CC0 1.0",
    },
    "wikipedia": {
        "name": "English Wikipedia",
        "url": "https://en.wikipedia.org/",
        "license": "CC BY-SA 4.0 (text excerpts; attribute the article URL)",
    },
}

INAT_TAXA = "https://api.inaturalist.org/v1/taxa"
WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"
WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"

IUCN_CODES = {
    "least concern": "LC",
    "near threatened": "NT",
    "vulnerable": "VU",
    "endangered": "EN",
    "critically endangered": "CR",
    "extinct in the wild": "EW",
    "extinct": "EX",
    "data deficient": "DD",
    "not evaluated": "NE",
}


# --- iNaturalist ------------------------------------------------------------------------------


def inat_taxon(http: Http, scientific_name: str) -> dict | None:
    """Best iNaturalist species match: exact active name first, then the top search hit."""
    data = http.get_json(
        INAT_TAXA, {"q": scientific_name, "rank": "species", "per_page": 10, "is_active": "true"}
    )
    results = [r for r in data.get("results", []) if r.get("rank") == "species"]
    want = norm_scientific(scientific_name)
    for r in results:
        if norm_scientific(r.get("name")) == want:
            return r
    for r in results:  # synonym hit, e.g. an old name that iNat now files under a new one
        if norm_scientific(r.get("matched_term")) == want:
            return r
    return None


def inat_fields(taxon: dict) -> dict:
    photo = taxon.get("default_photo") or {}
    photo_page = f"https://www.inaturalist.org/photos/{photo['id']}" if photo.get("id") else None
    return {
        "id": taxon.get("id"),
        "name": taxon.get("name"),
        "common_name": taxon.get("preferred_common_name"),
        "wikipedia_url": taxon.get("wikipedia_url"),
        "photo": {
            "url": photo.get("medium_url") or photo.get("url"),
            "license": photo.get("license_code"),
            "credit": photo.get("attribution"),
            "page": photo_page,
        }
        if photo
        else None,
    }


# --- Wikidata ---------------------------------------------------------------------------------

_SPARQL = """
SELECT ?name ?item ?iucnLabel ?rangeMap ?article WHERE {
  VALUES ?name { %s }
  ?item wdt:P225 ?name ; wdt:P105 wd:Q7432 ; wdt:P171+ wd:Q5113 .
  OPTIONAL { ?item wdt:P141 ?iucn . }
  OPTIONAL { ?item wdt:P181 ?rangeMap . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
"""


def wikidata_lookup(http: Http, names: list[str], chunk: int = 60) -> dict[str, dict]:
    """Map scientific name -> {qid, iucn_label, iucn_code, range_map_file, enwiki_title}.

    Restricted to species-rank items descending from Aves (Q5113) so plant or insect
    homonyms can't sneak in.
    """
    out: dict[str, dict] = {}
    unique = sorted({n for n in names if n})
    for i in range(0, len(unique), chunk):
        part = unique[i : i + chunk]
        values = " ".join(f'"{n.replace(chr(34), "")}"' for n in part)
        data = http.get_json(
            WIKIDATA_SPARQL, {"format": "json"}, data={"query": _SPARQL % values}
        )
        for b in data["results"]["bindings"]:
            name = b["name"]["value"]
            rec = out.setdefault(name, {"qid": b["item"]["value"].rsplit("/", 1)[-1]})
            if "iucnLabel" in b and "iucn_label" not in rec:
                label = b["iucnLabel"]["value"]
                if label.lower() in IUCN_CODES:  # unlabeled items come back as a Q-id
                    title = label.title().replace(" In ", " in ")
                    rec["iucn_label"] = title
                    rec["iucn_code"] = IUCN_CODES[label.lower()]
            if "rangeMap" in b and "range_map_file" not in rec:
                rec["range_map_file"] = unquote(b["rangeMap"]["value"].rsplit("/", 1)[-1])
            if "article" in b and "enwiki_title" not in rec:
                rec["enwiki_title"] = unquote(b["article"]["value"].rsplit("/", 1)[-1])
    return out


# --- Wikipedia --------------------------------------------------------------------------------


def wikipedia_title_from_url(url: str | None) -> str | None:
    if not url:
        return None
    path = urlparse(url).path
    if "/wiki/" not in path:
        return None
    return unquote(path.split("/wiki/", 1)[1])


def wikipedia_article(http: Http, title: str) -> dict | None:
    """Plain-text article (headings kept as '== X ==') with its canonical URL and revision."""
    data = http.get_json(
        WIKIPEDIA_API,
        {
            "action": "query",
            "prop": "extracts|info|revisions",
            "rvprop": "ids",
            "inprop": "url",
            "explaintext": 1,
            "exsectionformat": "wiki",
            "redirects": 1,
            "titles": title.replace("_", " "),
            "format": "json",
            "formatversion": 2,
        },
    )
    pages = data.get("query", {}).get("pages", [])
    if not pages or pages[0].get("missing") or not pages[0].get("extract"):
        return None
    page = pages[0]
    return {
        "title": page["title"],
        "url": page.get("fullurl"),
        "revision": (page.get("revisions") or [{}])[0].get("revid"),
        "text": page["extract"],
    }


# --- Wikimedia Commons ------------------------------------------------------------------------


def _strip_html(text: str | None) -> str | None:
    if not text:
        return None
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text)).split()) or None


def commons_file_info(http: Http, files: list[str], chunk: int = 50) -> dict[str, dict]:
    """File name -> {url, page, license, credit} for Commons files (used for range maps)."""
    out: dict[str, dict] = {}
    unique = sorted({f for f in files if f})
    for i in range(0, len(unique), chunk):
        part = unique[i : i + chunk]
        data = http.get_json(
            COMMONS_API,
            {
                "action": "query",
                "prop": "imageinfo",
                "iiprop": "url|extmetadata",
                "iiextmetadatafilter": "LicenseShortName|Artist|Credit",
                "titles": "|".join(f"File:{f}" for f in part),
                "format": "json",
                "formatversion": 2,
            },
        )
        query = data.get("query", {})
        # Commons normalises titles (e.g. underscores -> spaces); map them back.
        original = {n["to"]: n["from"] for n in query.get("normalized", [])}
        for page in query.get("pages", []):
            info = (page.get("imageinfo") or [None])[0]
            if not info:
                continue
            title = original.get(page["title"], page["title"])
            meta = info.get("extmetadata", {})
            out[title.removeprefix("File:")] = {
                "url": (info.get("url") or "").split("?", 1)[0] or None,
                "page": info.get("descriptionurl"),
                "license": _strip_html(meta.get("LicenseShortName", {}).get("value")),
                "credit": _strip_html(meta.get("Artist", {}).get("value")),
            }
    return out
