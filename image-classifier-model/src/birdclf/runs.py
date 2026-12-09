"""Every `birdclf` command records itself in its own folder under outputs/runs/.

    outputs/runs/<YYYY-MM-DD_HHMMSS>_<command>[_<details>]/
        run.json      command line, start and end time, duration, status (ok / failed / stopped)
        config.json   the full configuration the command ran with
        log.txt       everything the command printed, including the error if it failed
        ...           copies of the result files it wrote (metrics.json, bakeoff.json, reports, ...)
    outputs/runs/runs.tsv   one line per run: an index of everything that was run

Commands that write a report straight into the run folder (`predict`, `detcheck score`) ask for
it with `current()`.
"""

import json
import re
import shutil
import signal
import sys
import threading
import time
import traceback
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from birdclf import __version__, paths

MAX_COPY_BYTES = 50_000_000  # result files bigger than this are not copied into the run folder
INDEX_FIELDS = ["started", "seconds", "status", "command", "folder"]

_current: Path | None = None


def current() -> Path | None:
    """The folder of the run in progress (None outside `record`)."""
    return _current


def slug(text: str, max_len: int = 40) -> str:
    """Folder-name-safe version of `text`: 'Test For Classify' -> 'Test-For-Classify'."""
    s = re.sub(r"[^A-Za-z0-9._-]+", "-", str(text)).strip("-.")
    return s[:max_len].rstrip("-.") or "photos"


def make_dir(when: datetime, name: str, root: Path | None = None) -> Path:
    """Create and return a new, unique folder `<root>/<timestamp>_<name>`."""
    root = Path(root or paths.RUNS)
    base = root / f"{when:%Y-%m-%d_%H%M%S}_{name}"
    out, n = base, 2
    while out.exists():
        out = base.with_name(f"{base.name}-{n}")
        n += 1
    out.mkdir(parents=True)
    return out


def artifact_sources() -> list[Path]:
    """Files a command may (re)write whose copies belong in the run folder."""
    files = [
        p
        for folder in (paths.OUTPUTS, paths.TRAINING_OUTPUTS)
        for p in folder.glob("*")
        if p.is_file() and p.suffix != ".log"
    ]
    files += [paths.DETCHECK / name for name in ("score.json", "sweep.json", "nobird.json")]
    return files


class _Tee:
    """A stream that also writes to the run's log file."""

    def __init__(self, stream, log):
        self._stream, self._log = stream, log

    def write(self, text):
        n = self._stream.write(text)
        if not self._log.closed:
            self._log.write(text)
        return n

    def flush(self):
        self._stream.flush()
        if not self._log.closed:
            self._log.flush()

    def __getattr__(self, name):  # isatty, fileno, encoding, ... behave like the real stream
        return getattr(self._stream, name)


class Stopped(KeyboardInterrupt):
    """Raised when the process is asked to stop (SIGTERM), so the run is recorded as stopped."""


def _on_sigterm(signum, frame):
    raise Stopped(f"signal {signum}")


def _mtimes() -> dict[Path, float]:
    out = {}
    for src in artifact_sources():
        try:
            out[src] = src.stat().st_mtime
        except OSError:
            pass
    return out


def _copy_artifacts(run_dir: Path, before: dict[Path, float]) -> list[str]:
    """Copy the result files that are new or changed since the run started."""
    copied = []
    for src, mtime in _mtimes().items():
        if before.get(src) != mtime and src.stat().st_size <= MAX_COPY_BYTES:
            dest = run_dir / src.name
            if not dest.exists():  # a file the command wrote itself into the run folder wins
                shutil.copy2(src, dest)
                copied.append(src.name)
    return copied


def _add_report(run_dir: Path) -> bool:
    """report.html for runs that only wrote JSON (evaluate, bakeoff). Never fails the run."""
    try:
        from birdclf.review import run_report

        return run_report.write(run_dir) is not None
    except Exception as e:
        print(f"could not write report.html: {e!r}")
        return False


def _append_index(meta: dict, run_dir: Path) -> None:
    index = paths.RUNS / "runs.tsv"
    new = not index.exists()
    row = {**meta, "folder": run_dir.name}
    with open(index, "a", encoding="utf-8") as f:
        if new:
            f.write("\t".join(INDEX_FIELDS) + "\n")
        f.write("\t".join(str(row.get(k, "")).replace("\t", " ") for k in INDEX_FIELDS) + "\n")


@contextmanager
def record(name: str, argv: list[str], cfg: dict):
    """Run the body as one recorded run (see the module docstring)."""
    global _current
    started = datetime.now()
    t0, before = time.perf_counter(), _mtimes()
    run_dir = make_dir(started, name)
    meta = {
        "command": " ".join(["birdclf", *argv]),
        "started": started.isoformat(timespec="seconds"),
        "status": "running",
        "version": __version__,
        "python": sys.version.split()[0],
    }
    (run_dir / "run.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    (run_dir / "config.json").write_text(json.dumps(cfg, indent=1, default=str), encoding="utf-8")
    log = open(run_dir / "log.txt", "w", encoding="utf-8", buffering=1)  # noqa: SIM115
    out, err = sys.stdout, sys.stderr
    sys.stdout, sys.stderr = _Tee(out, log), _Tee(err, log)
    main_thread = threading.current_thread() is threading.main_thread()
    old_handler = signal.signal(signal.SIGTERM, _on_sigterm) if main_thread else None
    _current = run_dir
    status, error = "ok", None
    try:
        yield run_dir
    except KeyboardInterrupt as e:
        status, error = "stopped", type(e).__name__
        raise
    except SystemExit as e:
        if e.code not in (0, None):
            status, error = "failed", str(e.code)
            log.write(f"\nexit: {e.code}\n")
        raise
    except BaseException as e:
        status, error = "failed", f"{type(e).__name__}: {e}"
        log.write("\n" + traceback.format_exc())
        raise
    finally:
        _current = None
        sys.stdout, sys.stderr = out, err
        if main_thread:
            signal.signal(signal.SIGTERM, old_handler)
        log.close()
        meta.update(
            status=status,
            error=error,
            finished=datetime.now().isoformat(timespec="seconds"),
            seconds=round(time.perf_counter() - t0, 1),
            files=_copy_artifacts(run_dir, before),
        )
        (run_dir / "run.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
        if _add_report(run_dir):  # reads the finished run.json, so it comes after it
            meta["files"].append("report.html")
            (run_dir / "run.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
        _append_index(meta, run_dir)
        print(f"run recorded in {run_dir}")
