"""Image/video loading (JPEG, PNG, Fujifilm RAF, common video formats) and thumbnails."""

import hashlib
from collections.abc import Iterator
from pathlib import Path

from PIL import Image, ImageOps

IMG_EXT = {".jpg", ".jpeg", ".png", ".raf"}
VID_EXT = {".mp4", ".mov", ".avi", ".mkv", ".mts", ".m4v"}


def load_image(path, half_raw: bool = False) -> Image.Image:
    """Load an image as RGB. RAW (.raf) files are demosaiced; EXIF rotation is applied."""
    path = Path(path)
    if path.suffix.lower() == ".raf":
        import rawpy

        with rawpy.imread(str(path)) as raw:
            return Image.fromarray(raw.postprocess(half_size=half_raw))
    # exif_transpose fixes phone photos that are stored sideways
    return ImageOps.exif_transpose(Image.open(path)).convert("RGB")


def find_files(folder, exts=IMG_EXT, recursive: bool = True) -> list[Path]:
    """Sorted list of files in `folder` whose extension is in `exts` (case-insensitive)."""
    pattern = Path(folder).rglob("*") if recursive else Path(folder).iterdir()
    return sorted(p for p in pattern if p.is_file() and p.suffix.lower() in exts)


def frames(path, every_sec: float = 2, max_frames: int = 30) -> Iterator[tuple[float, Image.Image]]:
    """Yield (time_in_seconds, image): one frame for a photo, sampled frames for a video."""
    path = Path(path)
    if path.suffix.lower() in IMG_EXT:
        yield 0.0, load_image(path)
        return

    import cv2

    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    step = max(1, int(fps * every_sec))
    i = taken = 0
    while taken < max_frames and cap.grab():
        if i % step == 0:
            ok, frame = cap.retrieve()
            if ok:
                yield i / fps, Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                taken += 1
        i += 1
    cap.release()


def thumb_name(path) -> str:
    return hashlib.md5(str(path).encode()).hexdigest()[:12] + ".jpg"


def ensure_thumb(path, thumbs_dir, size: int = 360) -> str:
    """Create a cached JPEG thumbnail for `path` in `thumbs_dir`; return its file name."""
    thumbs_dir = Path(thumbs_dir)
    thumbs_dir.mkdir(parents=True, exist_ok=True)
    dest = thumbs_dir / thumb_name(path)
    if not dest.exists():
        img = load_image(path, half_raw=True)
        img.thumbnail((size, size))
        img.save(dest, quality=80)
    return dest.name
