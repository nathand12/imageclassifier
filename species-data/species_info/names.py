"""Name normalisation used to join datasets that spell species names slightly differently."""

import re
import unicodedata


def label_to_scientific(label: str) -> str:
    """'Turdus_migratorius' -> 'Turdus migratorius'."""
    return label.replace("_", " ").strip()


def norm_common(name: str | None) -> str:
    """Loose key for English names: case, accents, hyphens, apostrophes and grey/gray ignored.

    'Black-capped Chickadee' and "black capped chickadee" both -> 'black capped chickadee'.
    """
    if not name:
        return ""
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    text = text.lower().replace("grey", "gray")
    text = re.sub(r"['’`]", "", text)
    text = re.sub(r"[^a-z]+", " ", text)
    return text.strip()


def norm_scientific(name: str | None) -> str:
    if not name:
        return ""
    return " ".join(name.replace("_", " ").split()).capitalize()
