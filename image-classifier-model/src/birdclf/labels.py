"""Species label helpers (labels are scientific names with underscores, e.g. Turdus_migratorius)."""

import json
from pathlib import Path

from birdclf import paths


def load_common_names(path: Path = paths.COMMON_NAMES) -> dict[str, str]:
    if not Path(path).exists():
        return {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def pretty(label: str, common_names: dict[str, str]) -> str:
    """'Turdus_migratorius' -> 'American Robin (Turdus migratorius)'."""
    sci = label.replace("_", " ")
    common = common_names.get(label)
    return f"{common} ({sci})" if common else sci
