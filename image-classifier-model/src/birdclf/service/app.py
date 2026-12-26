"""The FastAPI app. Start it with:  uvicorn birdclf.service.app:app --port 8100

Set BIRDCLF_FAKE=1 to use the fake predictor (no weights, no GPU).
"""

import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

from birdclf.service import images
from birdclf.service.loader import ModelLoader
from birdclf.service.predictors import FakePredictor, Predictor, RealPredictor
from birdclf.service.schemas import ClassifyResponse, HealthResponse

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB


def create_app(loader: ModelLoader | None = None, max_upload_bytes: int = MAX_UPLOAD_BYTES):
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
            return loader.predictor.info()
        if loader.status == "error":
            body = {"status": "error", "detail": loader.error}
            return JSONResponse(body, status_code=503)
        return JSONResponse({"status": "loading"}, status_code=503)

    # A plain `def` endpoint: FastAPI runs it in a worker thread, so a long prediction
    # does not stop /health from answering.
    @app.post("/classify", response_model=ClassifyResponse)
    def classify(
        image: UploadFile,
        lat: float | None = Form(None, ge=-90, le=90),
        lon: float | None = Form(None, ge=-180, le=180),
        predictor: Predictor = Depends(get_predictor),
    ):
        data = image.file.read(max_upload_bytes + 1)
        if len(data) > max_upload_bytes:
            raise HTTPException(status_code=413, detail="Image is larger than the 20 MB limit")
        if not images.is_jpeg_or_png(data):
            raise HTTPException(status_code=415, detail="Only JPEG and PNG images are accepted")
        try:
            img = images.open_upright(data)
        except Exception:
            raise HTTPException(
                status_code=415, detail="The file is not a readable image"
            ) from None
        place = (lat, lon) if lat is not None and lon is not None else None
        return predictor.classify(img, image.filename or "", place)

    return app


app = create_app()
