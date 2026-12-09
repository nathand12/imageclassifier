"""Single source of truth for every file and folder location.

Move a folder? Change it here only -- everything else imports these names.

Classification needs only `models/` (plus `configs/`); `data/samples/` holds example photos and
`outputs/` what each run writes. Everything used only to build and measure the model lives in
`training/`: its data, checkpoints and results (see training/README.md).
"""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]  # image-classifier-model/

# --- configuration ---
CONFIGS = ROOT / "configs"
DEFAULT_CONFIG = CONFIGS / "default.toml"
LOCAL_CONFIG = CONFIGS / "local.toml"  # personal overrides, gitignored

# --- classification: the models `predict` / `batch` / `pipeline` load (gitignored) ---
# The model service can read weights kept elsewhere: set BIRDCLF_MODELS_DIR to that folder.
MODELS = Path(os.environ.get("BIRDCLF_MODELS_DIR") or ROOT / "models")
BIRD_MODEL = MODELS / "bird_model.pt"  # fine-tuned backbone + head + calibration
YOLO_WEIGHTS = MODELS / "yolov8m.pt"  # "contains a bird?" score for `filter`
NOBIRD_HEAD = MODELS / "nobird_head.pt"  # trained not-a-bird check
COMMON_NAMES = MODELS / "common_names.json"  # species label -> common name
HF_CACHE = MODELS / "hf-cache"  # Hugging Face downloads (BioCLIP 2, DFN2B; EVA-02 for bakeoff)
SAMPLES = ROOT / "data" / "samples"  # your own photos, default input for `predict`

# --- training only (gitignored data; see training/README.md) ---
TRAINING = ROOT / "training"
TRAINING_DATA = TRAINING / "data"
TRAINING_MODELS = TRAINING / "models"  # checkpoints, probes, backups, the v0.2 model
TRAINING_OUTPUTS = TRAINING / "outputs"  # metrics, bake-off, training logs

DINOV2_DIR = TRAINING_MODELS / "dinov2-base"  # frozen DINOv2 (bakeoff, v0.2 probe)
CLASSIFIER = TRAINING_MODELS / "classifier_inat.pt"  # v0.2 linear probe (fallback model)

INAT_DATA = TRAINING_DATA / "raw" / "inat"  # downloads; originals are deleted after cropping
MANIFEST = INAT_DATA / "manifest.tsv"  # every downloaded photo, so data can be regenerated
TEST_CANDIDATES = INAT_DATA / "test_candidates"  # temporary full-res test candidates
FIELD_TEST = INAT_DATA / "field_test"  # <species>/*.jpg, field-like held-out test set
TEST_SCORES = INAT_DATA / "test_scores.tsv"  # image-quality features of field_test images
FIELD_HARD = INAT_DATA / "field_hard.txt"  # relative paths of the hardest field_test images
CROPS = TRAINING_DATA / "processed" / "crops"  # {train,val}/<species>/<photo>.jpg crops
CROPS_TSV = CROPS / "crops.tsv"  # one row per crop, with the bird box inside the crop
EMBEDDINGS_ROOT = TRAINING_DATA / "processed" / "embeddings"  # <backbone>/{split}_{X,y}.npy
EMBEDDINGS = TRAINING_DATA / "processed" / "embeddings_inat"  # legacy cache of the first probe
WISE_CACHE = TRAINING_DATA / "processed" / "wise_cache"  # field-test crops for `wise`/`leakage`
CUB_ROOT = TRAINING_DATA / "cub" / "CUB_200_2011"  # secondary test set with GT boxes
CUB_MAP = TRAINING_DATA / "cub_to_inat.json"  # CUB class -> iNat species folder name
DETCHECK = TRAINING_DATA / "detcheck"  # labelled detector check set built from your photos

METRICS_JSON = TRAINING_OUTPUTS / "metrics.json"
BAKEOFF_JSON = TRAINING_OUTPUTS / "bakeoff.json"
USER_FEATURES = TRAINING_OUTPUTS / "user_photo_features.tsv"  # quality features of your photos
TEST_SET_MATCH_HTML = TRAINING_OUTPUTS / "test_set_match.html"

# --- run outputs (gitignored, safe to delete) ---
OUTPUTS = ROOT / "outputs"
RESULTS_TXT = OUTPUTS / "results.txt"
PREDICTIONS_CSV = OUTPUTS / "predictions.csv"
RUNS = OUTPUTS / "runs"  # one folder per command run: log, config, results (see runs.py)
REVIEW = OUTPUTS / "doubtful"  # copies of doubtful frames saved by `batch`
THUMBS = OUTPUTS / "thumbs"
BIRD_FILTER_CSV = OUTPUTS / "bird_filter.csv"
EXCLUDED_TXT = OUTPUTS / "excluded.txt"
KEEP_ANYWAY_TXT = OUTPUTS / "keep_anyway.txt"  # one full path per line
NOT_BIRDS_HTML = OUTPUTS / "not_birds.html"
REPORT_HTML = OUTPUTS / "report.html"
FOCUS_SPECIES = OUTPUTS / "focus_species.json"  # look-alikes found by `batch` -> `fetch --focus`
