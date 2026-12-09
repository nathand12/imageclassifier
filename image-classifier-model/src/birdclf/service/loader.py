"""Loads the model in a background thread so the web server can answer /health straight away."""

import threading
from collections.abc import Callable

from birdclf.service.predictors import Predictor


class ModelLoader:
    """Holds the model and how loading is going: "loading", "ok" or "error"."""

    def __init__(self) -> None:
        self.status = "loading"
        self.predictor: Predictor | None = None
        self.error: str | None = None

    @classmethod
    def ready(cls, predictor: Predictor) -> "ModelLoader":
        """A loader that is already done. Used by tests and the fake mode."""
        loader = cls()
        loader.predictor = predictor
        loader.status = "ok"
        return loader

    def start(self, build: Callable[[], Predictor]) -> None:
        """Run `build()` in a background thread and keep its result (or its error)."""
        threading.Thread(target=self._run, args=(build,), daemon=True).start()

    def _run(self, build: Callable[[], Predictor]) -> None:
        try:
            self.predictor = build()
            self.status = "ok"
        except BaseException as e:  # SystemExit too: birdclf raises it for a missing file
            self.error = f"{type(e).__name__}: {e}"
            self.status = "error"
