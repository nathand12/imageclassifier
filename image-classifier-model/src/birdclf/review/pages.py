"""Helpers shared by the HTML review pages (gallery report, not-birds page)."""

from pathlib import Path, PurePosixPath, PureWindowsPath

from birdclf import runs


def photo_link(path: str | Path, cfg: dict) -> str:
    """file:// link to the original photo, as the browser that opens the report will see it.

    `[report] path_map` rewrites path prefixes, e.g. {"/mnt/photos" = "C:/Users/me/Desktop/Trip"},
    so a report built inside a container links to the photos on the host.
    """
    p = Path(path).resolve().as_posix()
    for src, dst in cfg.get("report", {}).get("path_map", {}).items():
        src = src.rstrip("/")
        if p == src or p.startswith(src + "/"):
            host = dst.rstrip("/\\") + p[len(src) :]
            is_windows = len(host) > 1 and host[1] == ":"
            return (PureWindowsPath(host) if is_windows else PurePosixPath(host)).as_uri()
    return Path(p).as_uri()


def write_page(page: str, out: Path) -> None:
    """Write `out` (beside outputs/thumbs) and, during a recorded run, a copy in its run folder.

    The copy points two levels up for its thumbnails (outputs/runs/<run>/ -> outputs/thumbs/).
    """
    out.write_text(page, encoding="utf-8")
    run = runs.current()
    if run is not None:
        (run / out.name).write_text(page.replace('"thumbs/', '"../../thumbs/'), encoding="utf-8")
