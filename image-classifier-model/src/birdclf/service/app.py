"""The FastAPI app. Start it with:  uvicorn birdclf.service.app:app --port 8100

Set BIRDCLF_FAKE=1 to use the fake predictor (no weights, no GPU).
"""

import os
from contextlib import asynccontextmanager, contextmanager

from fastapi import Depends, FastAPI, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import TypeAdapter, ValidationError
from starlette.formparsers import MultiPartParser

from birdclf.service import images
from birdclf.service.limits import Gate
from birdclf.service.loader import ModelLoader
from birdclf.service.predictors import FakePredictor, Predictor, RealPredictor
from birdclf.service.repeats import Repeats, Shot, shrink
from birdclf.service.schemas import Box, ClassifyResponse, FingerprintResponse, HealthResponse

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB
BOXES = TypeAdapter(list[Box])
# Uploads stay in memory. By default, bigger ones go through a file on the disk in small pieces.
MultiPartParser.spool_max_size = MAX_UPLOAD_BYTES + 1


def create_app(
    loader: ModelLoader | None = None,
    max_upload_bytes: int = MAX_UPLOAD_BYTES,
    gate: Gate | None = None,
):
    """Build the app. Tests pass a ready `loader` and a small `max_upload_bytes`."""
    # Loading starts when the server starts (not when this file is imported), and only if the
    # caller did not hand in a ready-made loader.
    load_at_startup = loader is None
    loader = loader or ModelLoader()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if load_at_startup:
            if os.environ.get("BIRDCLF_FAKE") == "1":
                loader.predictor, loader.status = FakePredictor(), "ok"
            else:
                loader.start(RealPredictor)
        yield

    app = FastAPI(title="Bird model service", lifespan=lifespan)
    app.state.loader = loader
    repeats = Repeats()
    gate = gate or Gate()

    def get_loader(request: Request) -> ModelLoader:
        return request.app.state.loader

    def get_predictor(loader: ModelLoader = Depends(get_loader)) -> Predictor:
        """The loaded predictor, or a 503. Tests can replace this with their own."""
        if loader.predictor is None:
            raise HTTPException(status_code=503, detail="The model is not loaded yet")
        return loader.predictor

    @app.get("/health", response_model=HealthResponse, response_model_exclude_none=True)
    def health(loader: ModelLoader = Depends(get_loader)):
        if loader.predictor is not None:
            try:
                loader.predictor.check()
            except Exception as e:  # e.g. the GPU went away: loaded, but no photo would work
                body = {"status": "error", "detail": f"The model does not answer: {e}"[:300]}
                return JSONResponse(body, status_code=503)
            info = loader.predictor.info()
            return info.model_copy(update={"photos_at_once": gate.photos_at_once()})
        if loader.status == "error":
            body = {"status": "error", "detail": loader.error}
            return JSONResponse(body, status_code=503)
        return JSONResponse({"status": "loading"}, status_code=503)

    def read_image(image: UploadFile) -> bytes:
        data = image.file.read(max_upload_bytes + 1)
        if len(data) > max_upload_bytes:
            raise HTTPException(status_code=413, detail="Image is larger than the 20 MB limit")
        if not images.is_jpeg_or_png(data):
            raise HTTPException(status_code=415, detail="Only JPEG and PNG images are accepted")
        return data

    @contextmanager
    def opened(data: bytes):
        """The photo, as soon as the computer has room for it."""
        try:
            size = images.pixels(data)
        except Exception:
            raise HTTPException(415, "The file is not a readable image") from None
        with gate.photo(size):
            try:
                img = images.open_upright(data)
            except Exception:
                raise HTTPException(415, "The file is not a readable image") from None
            yield img

    # A plain `def` endpoint: FastAPI runs it in a worker thread, so a long prediction
    # does not stop /health from answering.
    @app.post("/classify", response_model=ClassifyResponse)
    def classify(
        image: UploadFile,
        lat: float | None = Form(None, ge=-90, le=90),
        lon: float | None = Form(None, ge=-180, le=180),
        series: str | None = Form(None, description="whose photo it is, and from which camera"),
        taken: float | None = Form(None, description="when it was taken, in seconds"),
        predictor: Predictor = Depends(get_predictor),
    ):
        """With `series` and `taken`, a photo that repeats the one before skips the model."""
        data = read_image(image)
        place = (lat, lon) if lat is not None and lon is not None else None
        with opened(data) as img:
            if series is None or taken is None:
                return predictor.classify(img, image.filename or "", place)
            shot = Shot(f"{series} {place}", taken, shrink(img))
            with repeats.turn(shot):
                answer = repeats.find(shot)
                if answer is None:
                    answer = predictor.classify(img, image.filename or "", place)
                    repeats.add(shot, answer)
                return answer

    @app.post("/fingerprint", response_model=FingerprintResponse)
    def fingerprint(
        image: UploadFile,
        boxes: str = Form(description="JSON list of boxes, as /classify answers them"),
        predictor: Predictor = Depends(get_predictor),
    ):
        """For birds that were found before fingerprints were kept. It does not name them again."""
        try:
            wanted = BOXES.validate_json(boxes)
        except ValidationError:
            raise HTTPException(status_code=422, detail="boxes is not a list of boxes") from None
        data = read_image(image)
        with opened(data) as img:
            return FingerprintResponse(fingerprints=predictor.fingerprints(img, wanted))

    return app


app = create_app()
