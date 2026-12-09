"""Rule-based extraction of structured fields from Wikipedia plain text.

Everything here is a heuristic over prose. The build marks these fields in
``meta.derived_fields`` so consumers know they are less reliable than the dataset fields.
"""

from __future__ import annotations

import re
from collections import Counter

# --- sections and sentences -------------------------------------------------------------------

_HEADING = re.compile(r"^(={2,6})\s*(.*?)\s*\1\s*$", re.M)


def split_sections(text: str) -> dict[str, str]:
    """{'lead': ..., 'description': ..., 'distribution and habitat': ...} from an extract.

    Keys are lower-cased headings. A heading's text includes its subsections, so
    'description' also covers a '=== Plumage ===' block below it.
    """
    heads = [(len(m.group(1)), m.group(2).strip().lower(), m.start(), m.end())
             for m in _HEADING.finditer(text)]
    sections: dict[str, str] = {"lead": text[: heads[0][2] if heads else len(text)].strip()}
    for i, (level, key, _, body_start) in enumerate(heads):
        end = len(text)
        for next_level, _, next_start, _ in heads[i + 1 :]:
            if next_level <= level:
                end = next_start
                break
        body = _HEADING.sub("", text[body_start:end]).strip()
        sections.setdefault(key, body)
    return {k: v for k, v in sections.items() if v}


DESCRIPTION_KEYS = ("description", "identification", "appearance", "morphology", "plumage")
RANGE_KEYS = ("distribution and habitat", "habitat and distribution", "range and habitat",
              "distribution", "range", "geographic range")
HABITAT_KEYS = ("habitat", "distribution and habitat", "habitat and distribution", "ecology")
DIET_KEYS = ("diet", "feeding", "food", "foraging")


def pick_section(sections: dict[str, str], keys: tuple[str, ...]) -> str | None:
    """Text of the first heading that equals a key, else the first that contains one."""
    for key in keys:
        if key in sections:
            return sections[key]
    for key in keys:
        for heading, body in sections.items():
            if heading != "lead" and key in heading:
                return body
    return None


_SENTENCE_END = re.compile(r"(?<=[.!?])[\"')\]]?\s+(?=[A-Z0-9\"(])")
_ABBREVIATIONS = ("St.", "Mt.", "ca.", "c.", "approx.", "Dr.", "Mr.", "Mrs.", "vs.", "no.")


def clean(text: str) -> str:
    """Tidy up plain-text extract leftovers like empty '( ; )' pronunciation brackets."""
    text = re.sub(r"\(\s*[;,]?\s*\)", "", text)
    text = re.sub(r"\(\s*;\s*", "(", text)
    text = re.sub(r"\s+([,.;:])", r"\1", text)
    return re.sub(r"\s{2,}", " ", text).strip()


def sentences(text: str | None) -> list[str]:
    if not text:
        return []
    out: list[str] = []
    for paragraph in text.split("\n"):
        paragraph = clean(paragraph)
        if not paragraph:
            continue
        parts = _SENTENCE_END.split(paragraph)
        buf = ""
        for part in parts:
            buf = f"{buf} {part}".strip() if buf else part
            # Don't break after "St." / "c." or a lone initial like "T." in "T. m. migratorius".
            if buf.endswith(_ABBREVIATIONS) or re.search(r"\b[A-Z]\.$", buf):
                continue
            out.append(buf)
            buf = ""
        if buf:
            out.append(buf)
    return out


def first_sentences(text: str | None, n: int = 2) -> str | None:
    picked = sentences(text)[:n]
    return " ".join(picked) if picked else None


# --- size -------------------------------------------------------------------------------------

_NUM = r"(\d+(?:\.\d+)?)"
_SIZE = re.compile(rf"{_NUM}(?:\s*(?:–|-|—|to|and)\s*{_NUM})?\s*(cm|mm|m)\b")
_NOT_BODY = re.compile(r"chord|tail|bill|culmen|beak|tarsus|wing length|egg|neck|leg|crest|nest")


def _to_cm(value: float, unit: str) -> float:
    return {"cm": value, "mm": value / 10, "m": value * 100}[unit]


def size_ranges(text: str | None) -> dict[str, dict | None]:
    """Body length and wingspan in cm from phrases like '23 to 28 cm (9.1 to 11.0 in) long with
    a wingspan ranging from 31 to 41 cm'."""
    found: dict[str, dict | None] = {"length_cm": None, "wingspan_cm": None}
    if not text:
        return found
    # A range ("12 to 15 cm") beats a single average ("14 cm") mentioned earlier.
    single: dict[str, dict] = {}

    def keep(key: str, rng: dict) -> None:
        if rng["min"] == rng["max"]:
            single.setdefault(key, rng)
        elif found[key] is None:
            found[key] = rng
    for m in _SIZE.finditer(text):
        lo = _to_cm(float(m.group(1)), m.group(3))
        hi = _to_cm(float(m.group(2)), m.group(3)) if m.group(2) else lo
        if hi < lo:
            lo, hi = hi, lo
        before = text[max(0, m.start() - 60) : m.start()].lower()
        after = text[m.end() : m.end() + 60].lower()
        after = re.sub(r"^\s*\)?\s*(\([^)]*\))?\s*", "", after)
        # Only the clause that holds the number decides what it measures.
        before = re.split(r"[.;]|\band\b|\bwhile\b|\bwhereas\b", before)[-1]
        rng = {"min": round(lo, 1), "max": round(hi, 1)}
        if re.search(r"wing\s?-?span|wing spread", before):
            if 8 <= lo and hi <= 400:
                keep("wingspan_cm", rng)
            continue
        if _NOT_BODY.search(before):
            continue
        is_length = re.match(r"(long|in (total |body |overall )?length|from bill)", after) or (
            re.search(r"length|measures?|measuring|long\b", before)
        )
        if is_length and 5 <= lo and hi <= 200:
            keep("length_cm", rng)
    for key, rng in single.items():
        if found[key] is None:
            found[key] = rng
    w, ln = found["wingspan_cm"], found["length_cm"]
    if w and ln and w["max"] < ln["min"]:  # a "wingspan" shorter than the bird is a misparse
        found["wingspan_cm"] = None
    return found


# --- colours ----------------------------------------------------------------------------------

COLOR_WORDS = {
    "black": "black", "blackish": "black", "jet": "black", "sooty": "black",
    "white": "white", "whitish": "white", "ivory": "white",
    "gray": "gray", "grey": "gray", "grayish": "gray", "greyish": "gray", "slate": "gray",
    "slaty": "gray", "ashy": "gray", "silver": "gray", "silvery": "gray",
    "brown": "brown", "brownish": "brown", "chocolate": "brown", "dusky": "brown",
    "buff": "buff", "buffy": "buff", "tan": "buff", "beige": "buff", "cream": "buff",
    "creamy": "buff", "fawn": "buff",
    "rufous": "rufous", "rusty": "rufous", "rust": "rufous", "chestnut": "rufous",
    "cinnamon": "rufous", "tawny": "rufous", "russet": "rufous", "ferruginous": "rufous",
    "maroon": "rufous",
    "olive": "olive", "olivaceous": "olive",
    "yellow": "yellow", "yellowish": "yellow", "golden": "yellow", "gold": "yellow",
    "lemon": "yellow",
    "orange": "orange", "orangish": "orange", "ochre": "orange", "apricot": "orange",
    "peach": "orange", "peachy": "orange",
    "red": "red", "reddish": "red", "crimson": "red", "scarlet": "red", "vermilion": "red",
    "pink": "pink", "pinkish": "pink", "rosy": "pink",
    "magenta": "pink",
    "purple": "purple", "purplish": "purple", "violet": "purple", "lilac": "purple",
    "blue": "blue", "bluish": "blue", "azure": "blue", "cobalt": "blue", "turquoise": "blue",
    "green": "green", "greenish": "green", "emerald": "green",
    "iridescent": "iridescent", "glossy": "iridescent",
}
_COLOR_ALT = "|".join(sorted(COLOR_WORDS, key=len, reverse=True))
_MODIFIER = r"(?:pale|dark|bright|dull|light|deep|rich|jet|dusky|glossy|iridescent|vivid|warm)"
# 'reddish-orange', 'blue-gray', 'pale yellow', 'black-and-white'
COLOR_PHRASE = (
    rf"(?:{_MODIFIER}[- ])?(?:{_COLOR_ALT})(?:(?:-and-|-| and | or |/)(?:{_COLOR_ALT}))?"
)
_COLOR_TOKEN = re.compile(rf"\b({_COLOR_ALT})\b", re.I)
# Hyphenated species names such as "red-tailed hawk" are not plumage descriptions.
_SPECIES_NAME = re.compile(rf"\b(?:{_COLOR_ALT})-(?:\w+ed|\w+ing)\s+[a-z]+", re.I)
_SKIP_SENTENCE = re.compile(
    r"\beggs?\b|\bnestlings?\b|\bchicks?\b|\bdowny\b|\bducklings?\b|\bhatchlings?\b|"
    r"\bhatching\b|\bcaptivity\b|\bdomestic\b",
    re.I,
)
# Bare-part colours (bill, legs, eyes) say less about how a bird looks than its plumage.
_BARE_PARTS = re.compile(r"\b(bill|beak|legs?|feet|eyes?|iris(?:es)?|cere|mandible|gape)\b", re.I)


def color_counts(text: str | None) -> Counter:
    """Colour mentions in a description; ones next to a bare part (bill, legs) count half."""
    counts: Counter = Counter()
    for sent in sentences(text):
        if _SKIP_SENTENCE.search(sent):
            continue
        sent = _SPECIES_NAME.sub(" ", sent)
        for m in _COLOR_TOKEN.finditer(sent):
            near = sent[max(0, m.start() - 30) : m.end() + 20]
            counts[COLOR_WORDS[m.group(1).lower()]] += 0.5 if _BARE_PARTS.search(near) else 1
    return counts


def colors(text: str | None) -> dict[str, list[str]] | None:
    """Most-mentioned colours in the description: top two are 'primary', next four 'accent'."""
    ranked = [c for c, _ in color_counts(text).most_common()]
    if not ranked:
        return None
    return {"primary": ranked[:2], "accent": ranked[2:6]}


# --- plumage by sex/age -----------------------------------------------------------------------

_SEX_AGE = re.compile(
    r"\b(?P<female>females?|hens?)\b|\b(?P<male>males?|drakes?|cocks?)\b|"
    r"\b(?P<juvenile>juveniles?|immatures?|young birds?|first[- ]year|fledglings?|subadults?)\b",
    re.I,
)
_MEASUREMENT = re.compile(r"\d\s*(cm|mm|g|kg|in|oz|lb)\b")
_LOOKS = re.compile(
    r"plumage|resembl|duller|paler|brighter|darker|similar|colou?r|marking|feather|appearance|"
    r"lacks?\b|patch|streak|spott|barr|larger|smaller|identical",
    re.I,
)


def plumage(text: str | None, max_sentences: int = 3) -> dict[str, str | None]:
    """Group description sentences by the first sex/age word they mention."""
    groups: dict[str, list[str]] = {"adult": [], "adult_male": [], "adult_female": [],
                                    "juvenile": []}
    for sent in sentences(text):
        if _MEASUREMENT.search(sent) or _SKIP_SENTENCE.search(sent):
            continue
        if not _COLOR_TOKEN.search(sent) and not _LOOKS.search(sent):
            continue  # e.g. "noises made by juveniles" says nothing about looks
        m = _SEX_AGE.search(sent)
        key = "adult"
        if m:
            key = {"female": "adult_female", "male": "adult_male", "juvenile": "juvenile"}[
                m.lastgroup
            ]
        if len(groups[key]) < max_sentences:
            groups[key].append(sent)
    return {k: (" ".join(v) if v else None) for k, v in groups.items()}


_ALIKE = re.compile(
    r"sexes (?:are |look )?(?:similar|alike|identical)|(?:are|is) (?:sexually )?monomorphic|"
    r"sexes (?:are )?indistinguishable|similar in (?:plumage|appearance)",
    re.I,
)
_DIFFER = re.compile(
    r"sexually dimorphic|\bdimorphic\b|sexes differ|sexual dimorphism|"
    r"(?:male|female)s? (?:is|are) (?:much |considerably |slightly )?(?:larger|smaller|duller|"
    r"brighter|paler|darker)",
    re.I,
)


def sexually_dimorphic(text: str | None) -> bool | None:
    """True/False when the description says so, else inferred from separate male and female
    plumage descriptions; None when neither is available."""
    if not text:
        return None
    if re.search(r"monomorphic", text, re.I):
        return False
    alike, differ = _ALIKE.search(text), _DIFFER.search(text)
    if differ and not alike:
        return True
    if alike:
        return False
    groups = plumage(text)
    male, female = groups["adult_male"], groups["adult_female"]
    if male and female:
        same = re.compile(r"identical|similar|alike|resembles? the male|same as the male", re.I)
        return not (same.search(male) or same.search(female))
    return None


# --- field marks ------------------------------------------------------------------------------

PARTS = [
    "undertail coverts", "undertail-coverts", "under-tail coverts", "wing coverts",
    "wing-coverts", "ear coverts", "ear-coverts", "eye-ring", "eye ring", "eyering", "eye arcs",
    "eye-arcs", "eye-stripe", "eye stripe", "eyestripe", "eyebrow", "supercilium", "supercilia",
    "wing bars", "wing-bars", "wingbars", "wing bar", "wingbar", "wing patch", "wing patches",
    "breast band", "tail feathers", "outer tail feathers", "tail band", "tail tip",
    "head", "crown", "cap", "nape", "hindneck", "neck", "face", "cheeks", "cheek", "mask",
    "lores", "forehead", "throat", "chin", "bib", "breast", "chest", "belly", "vent", "flanks",
    "sides", "underparts", "upperparts", "back", "mantle", "rump", "uppertail", "tail", "wings",
    "wing", "speculum", "primaries", "secondaries", "tertials", "shoulders", "shoulder",
    "epaulets", "epaulettes", "bill", "beak", "legs", "feet", "eyes", "iris", "irises", "crest",
    "collar", "hood", "gorget", "plumes", "patch", "spot", "spots", "streaks", "stripes",
    "bars", "barring", "streaking", "spotting",
]
_PART_ALT = "|".join(re.escape(p) for p in sorted(PARTS, key=len, reverse=True))
_MARK_BEFORE = re.compile(rf"\b({COLOR_PHRASE})\s+({_PART_ALT})\b", re.I)
_MARK_AFTER = re.compile(
    rf"\bthe ({_PART_ALT})(?:,? and (?:the )?({_PART_ALT}))? (?:is|are) "
    r"(?:(?:mainly|mostly|largely|entirely|usually|often|typically|generally) )?"
    rf"({COLOR_PHRASE})\b",
    re.I,
)


def _canon_mark(color: str, part: str) -> str:
    color = color.lower().replace("grey", "gray").replace(" or ", "/")
    return f"{color} {part.lower()}"


def field_marks(text: str | None, limit: int = 6) -> list[str]:
    """Colour + body-part phrases ('orange breast', 'white eye arcs'), in order of appearance."""
    marks: list[tuple[int, str]] = []
    for sent_no, sent in enumerate(sentences(text)):
        if _SKIP_SENTENCE.search(sent):
            continue
        sent_clean = _SPECIES_NAME.sub(" ", sent)
        for m in _MARK_BEFORE.finditer(sent_clean):
            marks.append((sent_no * 1000 + m.start(), _canon_mark(m.group(1), m.group(2))))
        for m in _MARK_AFTER.finditer(sent_clean):
            for part in (m.group(1), m.group(2)):
                if part:
                    marks.append((sent_no * 1000 + m.start(), _canon_mark(m.group(3), part)))
    out: list[str] = []
    seen_parts: set[str] = set()
    for _, mark in sorted(marks):
        part = mark.split(" ", 1)[1] if " " in mark else mark
        part = part.rsplit(" ", 1)[-1]
        if mark in out or part in seen_parts:
            continue
        seen_parts.add(part)
        out.append(mark)
        if len(out) >= limit:
            break
    return out


# --- habitat sentences ------------------------------------------------------------------------

_HABITAT_WORDS = re.compile(
    r"habitat|inhabit|forest|woodland|grassland|marsh|wetland|shrub|scrub|desert|tundra|"
    r"coast|park|garden|lake|river|prairie|meadow|field|swamp|thicket|savanna|cliff|"
    r"urban|suburban|farmland|pond|estuar|beach|ocean|sea\b",
    re.I,
)


_HABITAT_STRONG = re.compile(
    r"\b(?:breeding|natural|preferred|typical|main|primary|nesting|wintering) habitats?\b|"
    r"\bhabitats? (?:is|are|includes?|consists?|of|ranges?|varies)\b|\binhabits?\b|"
    r"\bfound in\b|\blives in\b|\boccurs in\b|\bprefers?\b",
    re.I,
)


def habitat_sentences(text: str | None, exclude: str | None = None, n: int = 2) -> str | None:
    """Sentences that describe habitat: ones that say 'habitat'/'inhabits' first."""
    pool = [s for s in sentences(text) if not exclude or s not in exclude]
    strong = [s for s in pool if _HABITAT_STRONG.search(s) and _HABITAT_WORDS.search(s)]
    picked = strong[:n] or [s for s in pool if _HABITAT_WORDS.search(s)][:n]
    return " ".join(picked) if picked else None
