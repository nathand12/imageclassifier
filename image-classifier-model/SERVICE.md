# Model service

A small FastAPI app that wraps `birdclf` (`Predictor.predict_all`). The backend sends it a photo
and gets back the birds found, each with a box and up to 5 species guesses. Port 8100, no login.
The contract is `docs/API.md` section 7. Code: `src/birdclf/service/`.

## Set up

The service uses the same virtual environment as the rest of `birdclf`. Add the service extras once:

```bash
uv pip install --python .venv/bin/python -e ".[service]"
```

(`httpx` in that extra is only for the tests.)
Check: `.venv/bin/python -c "import birdclf, fastapi, torch; print(torch.cuda.is_available())"`.

## Start it

```bash
./run_service.sh                    # real model; /health says 503 "loading" for ~a minute
BIRDCLF_FAKE=1 ./run_service.sh     # fake: instant, no weights, no GPU
```

On Windows run `.venv\Scripts\python -m uvicorn birdclf.service.app:app --host 0.0.0.0 --port 8100`
(set `BIRDCLF_MODELS_DIR` first if the weights live elsewhere).

## Environment variables

| Variable | Meaning |
| --- | --- |
| `BIRDCLF_MODELS_DIR` | Folder with `bird_model.pt`, `yolo11x.pt`, `nobird_head.pt`, `common_names.json`, `hf-cache/`. Default: `models/` in this folder. |
| `BIRDCLF_FAKE` | `1` = fake predictor (answer depends only on the file name: `empty`, `multi`, else one robin). |

Hugging Face stays offline (`hf_offline = true` in `configs/default.toml`). The service writes no
files. Which YOLO file is used comes from `detection.crop.model` in the config (`yolo11x.pt`).

## Tests

```bash
.venv/bin/python -m pytest tests/test_service.py   # service only; no GPU or weights needed
.venv/bin/python -m pytest                          # everything
```

## Try it

```bash
curl localhost:8100/health
curl -F image=@photo.jpg localhost:8100/classify
```
