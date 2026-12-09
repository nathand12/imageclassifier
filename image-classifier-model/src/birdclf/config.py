"""Load settings: configs/default.toml, overridden by configs/local.toml if present."""

import tomllib
from pathlib import Path

from birdclf import paths


def _merge(base: dict, override: dict) -> dict:
    out = dict(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = _merge(out[key], value)
        else:
            out[key] = value
    return out


def load(default: Path = paths.DEFAULT_CONFIG, local: Path = paths.LOCAL_CONFIG) -> dict:
    with open(default, "rb") as f:
        cfg = tomllib.load(f)
    if local.exists():
        with open(local, "rb") as f:
            cfg = _merge(cfg, tomllib.load(f))
    return cfg


def resolve_folder(arg: str | None, cfg: dict) -> Path:
    """Photo folder from the command line, else `photo_folder` in configs/local.toml."""
    folder = arg or cfg.get("photo_folder")
    if not folder:
        raise SystemExit(
            "No photo folder given. Pass one on the command line or set "
            "photo_folder in configs/local.toml (see configs/local.example.toml)."
        )
    path = Path(folder).expanduser()
    if not path.is_dir():
        raise SystemExit(f"Photo folder not found: {path}")
    return path
