"""Checking and opening an uploaded image."""

import io

from PIL import Image, ImageOps


def is_jpeg_or_png(data: bytes) -> bool:
    """Look at the file's first bytes (its "magic number"), not at its name."""
    return data.startswith(b"\xff\xd8\xff") or data.startswith(b"\x89PNG\r\n\x1a\n")


def open_upright(data: bytes) -> Image.Image:
    """Open the image and apply its EXIF rotation note, so width/height/boxes match what a
    browser shows. Raises an exception if the bytes are not a readable image."""
    img = Image.open(io.BytesIO(data))
    return ImageOps.exif_transpose(img).convert("RGB")
