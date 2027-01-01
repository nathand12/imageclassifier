"""How many photos may be worked on at once. Measured on the computer, not set by hand.

Preparing a photo (opening it, cutting out the birds) is CPU work and needs memory for its pixels.
A photo may start when a core is free for it and its pixels fit in the memory that is free right
now, with some left over for everything else. One photo may always run, so a small computer is
slow rather than stuck.
"""

import os
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

CORES_SHARE = 0.5  # of the processor; the rest is for the database, the app and the user
MEMORY_SHARE = 0.8  # of the free memory
BYTES_PER_PIXEL = 10  # the open photo (4), the detector's copy (3) and room for making it (3)
TYPICAL_PIXELS = 26_000_000  # to say how many photos fit before any has arrived
CGROUP = Path("/sys/fs/cgroup")


def cores() -> float:
    """Cores this program may use, also when a container has fewer than the computer."""
    count = float(len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else 0)
    count = count or float(os.cpu_count() or 1)
    try:
        quota, period = (CGROUP / "cpu.max").read_text().split()
        return count if quota == "max" else min(count, int(quota) / int(period))
    except (OSError, ValueError):
        return count


def free_memory() -> int | None:
    """Free bytes: of the computer or of the container, whichever is less. None if unknown."""
    free = []
    try:
        lines = Path("/proc/meminfo").read_text().splitlines()
        free.append(next(int(x.split()[1]) * 1024 for x in lines if x.startswith("MemAvailable")))
    except (OSError, StopIteration):
        pass
    try:
        limit = int((CGROUP / "memory.max").read_text())
        stat = dict(x.split() for x in (CGROUP / "memory.stat").read_text().splitlines())
        # Cached files do not count: the system drops them when the memory is needed.
        free.append(limit - int((CGROUP / "memory.current").read_text()) + int(stat["file"]))
    except (OSError, ValueError, KeyError):  # no container, or one without a limit ("max")
        pass
    return max(0, min(free)) if free else None


class Gate:
    """Lets photos in while the computer can take them; the others wait."""

    def __init__(
        self,
        cores: Callable[[], float] = cores,
        free_memory: Callable[[], int | None] = free_memory,
    ) -> None:
        self.most = max(1, int(cores() * CORES_SHARE))
        self._free_memory = free_memory
        self._running: list[int] = []  # bytes each photo may need
        self._budget = self._usable()
        self._changed = threading.Condition()

    def _usable(self) -> float:
        free = self._free_memory()
        return float("inf") if free is None else free * MEMORY_SHARE

    def _fits(self, need: int) -> bool:
        if not self._running:
            self._budget = self._usable()  # nothing of ours is in memory: a clean measurement
            return True
        if len(self._running) >= self.most or sum(self._running) + need > self._budget:
            return False
        return need <= self._usable()  # another program may have taken memory since

    @contextmanager
    def photo(self, pixels: int) -> Iterator[None]:
        need = pixels * BYTES_PER_PIXEL
        with self._changed:
            # The time limit: memory that another program gives back wakes nobody up.
            while not self._fits(need):
                self._changed.wait(timeout=1)
            self._running.append(need)
        try:
            yield
        finally:
            with self._changed:
                self._running.remove(need)
                self._changed.notify_all()

    def photos_at_once(self) -> int:
        """How many usual photos fit now; the app sends about this many."""
        with self._changed:
            budget = self._budget if self._running else self._usable()
        fit = budget / (TYPICAL_PIXELS * BYTES_PER_PIXEL)
        return max(1, int(min(self.most, fit)))
