"""The JSON shapes the service sends back (see docs/API.md section 7)."""

from pydantic import BaseModel


class Guess(BaseModel):
    label: str  # scientific name with an underscore, e.g. Turdus_migratorius
    common_name: str
    confidence: float  # 0 to 1


class Box(BaseModel):
    # Whole pixels, inside the (already rotated) image.
    x1: int
    y1: int
    x2: int
    y2: int


class Bird(BaseModel):
    box: Box
    detector_confidence: float
    needs_review: bool  # true when the best guess is below `predict.low_conf`
    top: list[Guess]  # up to 5, best first


class ImageSize(BaseModel):
    width: int
    height: int


class ClassifyResponse(BaseModel):
    model_version: str
    image: ImageSize
    birds: list[Bird]  # empty when no bird was found


class HealthResponse(BaseModel):
    status: str  # "ok", "loading" or "error"
    model: str | None = None
    model_version: str | None = None
    device: str | None = None
    species_count: int | None = None
    detail: str | None = None  # only when status is "error"
