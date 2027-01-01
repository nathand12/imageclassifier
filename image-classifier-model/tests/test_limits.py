"""Tests for the automatic limits: photos at once, and a GPU whose memory is full."""

import threading

import pytest
import torch

from birdclf import gpu
from birdclf.service import limits
from birdclf.service.limits import BYTES_PER_PIXEL, MEMORY_SHARE, TYPICAL_PIXELS, Gate

PHOTO = TYPICAL_PIXELS * BYTES_PER_PIXEL / MEMORY_SHARE  # free memory that one photo asks for


def gate(cores=16, photos=100.0) -> Gate:
    return Gate(cores=lambda: cores, free_memory=lambda: int(photos * PHOTO) + 10)


@pytest.mark.parametrize(
    ("cores", "photos", "expected"),
    [(16, 100, 8), (16, 3, 3), (4, 100, 2), (1, 100, 1), (16, 0.2, 1)],
)
def test_photos_at_once_follows_the_computer(cores, photos, expected):
    assert gate(cores, photos).photos_at_once() == expected


def test_unknown_memory_leaves_the_cores_as_limit():
    assert Gate(cores=lambda: 8, free_memory=lambda: None).photos_at_once() == 4


def enters(g: Gate, pixels: int = TYPICAL_PIXELS) -> threading.Event:
    """Set as soon as a photo in another thread is let in (it leaves again at once)."""
    inside = threading.Event()

    def work():
        with g.photo(pixels):
            inside.set()

    threading.Thread(target=work, daemon=True).start()
    return inside


def test_a_photo_waits_until_there_is_room():
    g = gate(photos=1.5)
    with g.photo(TYPICAL_PIXELS):
        second = enters(g)
        assert not second.wait(0.2)
        assert enters(g, 1000).wait(1)  # a small one still fits
    assert second.wait(1)


def test_a_photo_waits_while_another_program_has_the_memory():
    free = {"photos": 10.0}
    g = Gate(cores=lambda: 16, free_memory=lambda: int(free["photos"] * PHOTO))
    with g.photo(TYPICAL_PIXELS):
        free["photos"] = 0.5
        second = enters(g)
        assert not second.wait(0.2)
        free["photos"] = 10.0
        assert second.wait(2)


def test_one_photo_always_runs_even_if_it_is_too_big():
    assert enters(gate(photos=0.1)).wait(1)


def test_container_limits_count(tmp_path, monkeypatch):
    monkeypatch.setattr(limits, "CGROUP", tmp_path)
    (tmp_path / "cpu.max").write_text("50000 100000")
    (tmp_path / "memory.max").write_text("5000")
    (tmp_path / "memory.current").write_text("3000")
    (tmp_path / "memory.stat").write_text("anon 2000\nfile 1000\n")
    assert limits.cores() == 0.5
    assert limits.free_memory() == 3000  # cached files can be dropped
    (tmp_path / "cpu.max").write_text("max 100000")
    (tmp_path / "memory.max").write_text("max")
    assert limits.cores() >= 1
    assert limits.free_memory() != 3000


def test_full_gpu_halves_the_parts():
    sizes = []

    def run(start, end):
        sizes.append(end - start)
        if end - start > 2:
            raise torch.cuda.OutOfMemoryError
        return list(range(start, end))

    parts = gpu.in_parts(run, 8, 8)
    assert sum(parts, []) == list(range(8))
    assert sizes == [8, 4, 2, 2, 2, 2]


def test_full_gpu_gives_up_after_a_second_try():
    tries = []

    def run(start, end):
        tries.append(start)
        raise torch.cuda.OutOfMemoryError

    with pytest.raises(torch.cuda.OutOfMemoryError):
        gpu.in_parts(run, 1, 1)
    assert len(tries) == 2
    assert gpu.LOCK.acquire(blocking=False)  # not left locked
    gpu.LOCK.release()
