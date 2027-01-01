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
    ImageOps.exif_transpose(img, in_place=True)  # in place: no second copy of a big photo
    img.load()
    return img if img.mode == "RGB" else img.convert("RGB")


def pixels(data: bytes) -> int:
    """How many pixels the photo has. Reads only the start of the file."""
    with Image.open(io.BytesIO(data)) as img:
        return img.width * img.height
