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
INAT_OBSERVATIONS = "https://api.inaturalist.org/v1/observations"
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


# --- Photo licenses -------------------------------------------------------------------------

# Licenses that allow commercial use. Same policy as frontend/src/lib/photoLicense.ts.
OPEN_LICENSES = {"cc0", "pd", "pdm", "public-domain", "cc-by", "cc-by-sa"}
NEEDS_CREDIT = {"cc-by", "cc-by-sa"}
# iNaturalist's observation search takes its own license codes.
INAT_OPEN_LICENSE_CODES = "cc0,cc-by,cc-by-sa"


def normalize_license(license: str | None) -> str | None:
    """Normalize a license name: "CC BY-SA 4.0" -> "cc-by-sa", "CC0" -> "cc0"."""
    if not license:
        return None
    norm = re.sub(r"[\s_]+", "-", license.strip().lower())
    return re.sub(r"-\d+(\.\d+)*$", "", norm)


def photo_is_open(photo: dict | None) -> bool:
    """True when the photo may be shown commercially: an open license, plus a credit if needed."""
    if not photo or not photo.get("url"):
        return False
    kind = normalize_license(photo.get("license"))
    if kind not in OPEN_LICENSES:
        return False
    return kind not in NEEDS_CREDIT or bool((photo.get("credit") or "").strip())


# --- iNaturalist ------------------------------------------------------------------------------


def inat_taxon(http: Http, scientific_name: str, common_name: str | None = None) -> dict | None:
    """Best iNaturalist species match: exact active name first, then a synonym hit.

    iNaturalist's search misses some short names (e.g. "Alle alle"), so when the scientific
    name finds nothing the common name is searched too, still requiring the scientific name.
    """
    want = norm_scientific(scientific_name)
    for query in [scientific_name, common_name] if common_name else [scientific_name]:
        data = http.get_json(
            INAT_TAXA, {"q": query, "rank": "species", "per_page": 10, "is_active": "true"}
        )
        results = [r for r in data.get("results", []) if r.get("rank") == "species"]
        for r in results:
            if norm_scientific(r.get("name")) == want:
                return r
        for r in results:  # synonym hit, e.g. an old name that iNat now files under a new one
            if norm_scientific(r.get("matched_term")) == want:
                return r
    return None


def inat_photo(photo: dict | None) -> dict | None:
    """An iNaturalist photo object -> {url, page, license, credit, source}, medium size."""
    if not photo or not photo.get("url"):
        return None
    url = photo.get("medium_url") or re.sub(r"/square\.", "/medium.", photo["url"])
    return {
        "url": url,
        "page": f"https://www.inaturalist.org/photos/{photo['id']}" if photo.get("id") else None,
        "license": photo.get("license_code"),
        "credit": photo.get("attribution"),
        "source": "iNaturalist",
    }


def inat_fields(taxon: dict) -> dict:
    return {
        "id": taxon.get("id"),
        "name": taxon.get("name"),
        "common_name": taxon.get("preferred_common_name"),
        "wikipedia_url": taxon.get("wikipedia_url"),
        "photo": inat_photo(taxon.get("default_photo")),
    }


def inat_taxon_photos(http: Http, taxon_ids: list[int], chunk: int = 30) -> dict[int, list[dict]]:
    """Taxon id -> its curated photos (the ones shown on the iNaturalist taxon page), in order."""
    out: dict[int, list[dict]] = {}
    unique = sorted({i for i in taxon_ids if i})
    for i in range(0, len(unique), chunk):
        part = unique[i : i + chunk]
        data = http.get_json(f"{INAT_TAXA}/{','.join(map(str, part))}")
        for taxon in data.get("results", []):
            photos = [inat_photo(tp.get("photo")) for tp in taxon.get("taxon_photos") or []]
            out[taxon["id"]] = [p for p in photos if p]
    return out


# --- Wikidata ---------------------------------------------------------------------------------

_SPARQL = """
SELECT ?name ?item ?iucnLabel ?rangeMap ?image ?article WHERE {
  VALUES ?name { %s }
  ?item wdt:P225 ?name ; wdt:P105 wd:Q7432 ; wdt:P171+ wd:Q5113 .
  OPTIONAL { ?item wdt:P141 ?iucn . }
  OPTIONAL { ?item wdt:P181 ?rangeMap . }
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
"""


def wikidata_lookup(http: Http, names: list[str], chunk: int = 60) -> dict[str, dict]:
    """Map scientific name -> {qid, iucn_label, iucn_code, range_map_file, image_file,
    enwiki_title}.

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
            if "image" in b and "image_file" not in rec:
                rec["image_file"] = unquote(b["image"]["value"].rsplit("/", 1)[-1])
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


def commons_file_info(
    http: Http, files: list[str], chunk: int = 50, thumb_width: int | None = None
) -> dict[str, dict]:
    """File name -> {url, page, license, credit} for Commons files (range maps and photos).

    With ``thumb_width`` the url is a thumbnail that wide instead of the full-size original.
    """
    out: dict[str, dict] = {}
    unique = sorted({f for f in files if f})
    for i in range(0, len(unique), chunk):
        part = unique[i : i + chunk]
        params = {
            "action": "query",
            "prop": "imageinfo",
            "iiprop": "url|extmetadata",
            "iiextmetadatafilter": "LicenseShortName|Artist|Credit",
            "titles": "|".join(f"File:{f}" for f in part),
            "format": "json",
            "formatversion": 2,
        }
        if thumb_width:
            params["iiurlwidth"] = thumb_width
        data = http.get_json(COMMONS_API, params)
        query = data.get("query", {})
        # Commons normalises titles (e.g. underscores -> spaces); map them back.
        original = {n["to"]: n["from"] for n in query.get("normalized", [])}
        for page in query.get("pages", []):
            info = (page.get("imageinfo") or [None])[0]
            if not info:
                continue
            title = original.get(page["title"], page["title"])
            meta = info.get("extmetadata", {})
            url = (thumb_width and info.get("thumburl")) or info.get("url") or ""
            out[title.removeprefix("File:")] = {
                "url": url.split("?", 1)[0] or None,
                "page": info.get("descriptionurl"),
                "license": _strip_html(meta.get("LicenseShortName", {}).get("value")),
                "credit": _strip_html(meta.get("Artist", {}).get("value")),
            }
    return out
