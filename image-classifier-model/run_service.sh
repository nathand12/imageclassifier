#!/usr/bin/env bash
# Start the model service on port 8100.
#   ./run_service.sh              real model (weights from ./models, or $BIRDCLF_MODELS_DIR)
#   BIRDCLF_FAKE=1 ./run_service.sh   fake predictor, no weights, no GPU
# Windows (PowerShell), from this folder:
#   $env:BIRDCLF_MODELS_DIR = "C:\path\to\image-classifier-model\models"
#   .venv\Scripts\python -m uvicorn birdclf.service.app:app --host 0.0.0.0 --port 8100
set -euo pipefail
cd "$(dirname "$0")"
exec .venv/bin/python -m uvicorn birdclf.service.app:app --host 0.0.0.0 --port 8100
