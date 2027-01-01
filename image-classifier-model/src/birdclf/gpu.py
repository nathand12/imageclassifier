"""The GPU: one lock around its work, and what to do when its memory runs out.

Opening a photo, cutting crops and resizing them is CPU work and runs in parallel. Only the model
calls take turns: they keep the GPU busy anyway, and the detector is not safe to call twice at once.
(Measured 2026-12-31: the detector needs 26 ms per photo alone and in batches of 2, 4 and 8.)
"""

import threading
from collections.abc import Callable
from typing import TypeVar

LOCK = threading.RLock()
SHARE = 0.9  # of the GPU's memory at most: the screen and other programs need some too

T = TypeVar("T")


def leave_room() -> None:
    """Never take all of the GPU's memory. Called once, before the models are loaded."""
    import torch

    if torch.cuda.is_available():
        torch.cuda.set_per_process_memory_fraction(SHARE)


def give_back() -> None:
    """Return the memory that is kept for the next photo, so a game can have it."""
    import torch

    if torch.cuda.is_available():
        with LOCK:
            torch.cuda.empty_cache()


def in_parts(run: Callable[[int, int], T], count: int, size: int) -> list[T]:
    """`run(start, end)` over `count` things, `size` at a time.

    When the GPU's memory is full (a game was started), the parts get half as big, down to one.
    """
    import torch

    done: list[T] = []
    start, retried = 0, False
    while start < count:
        end = min(start + size, count)
        full = False
        try:
            with LOCK:
                done.append(run(start, end))
        except torch.cuda.OutOfMemoryError:
            if retried:
                raise
            full = True
        if full:  # outside the `except`: until it ends, the failed try keeps its memory
            retried = end - start == 1  # a single one gets one more try, with a clean memory
            size = max(1, (end - start) // 2)
            give_back()
        else:
            start, retried = end, False
    return done
