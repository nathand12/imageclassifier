# birdclf: bird species classifier for personal photos

Identifies bird species in my own camera photos (JPEG, Fujifilm RAW, and video). It is trained on
research-grade, openly licensed iNaturalist observations, and it comes with review tools to triage
thousands of trip photos. Everything runs locally; photos never leave the machine.

**v0.3:** BioCLIP 2 fine-tuned on 254k bird crops, covering 854 US + Canada species.

| Test set | Photos | Top-1 | Top-5 | Named at 97% accuracy | v0.2 top-1 |
|---|---:|---:|---:|---:|---:|
| **Field test** (iNat photos matched to my camera shots) | 16,352 | **85.1%** | 92.8% | **72%** | 64.6% |
| Field hard (the hardest third of those) | 5,397 | 71.7% | 83.2% | 34% | 47.7% |
| Validation crops | 40,840 | 91.7% | 96.9% | 90% | 70.5% |
| CUB-200 (independent dataset) | 11,265 | 89.9% | 96.3% | n/a | 74.9% |

<sub>Every photo goes through the full pipeline: detect, crop, classify, with test-time augmentation. "Named at 97% accuracy" is the share of photos whose confidence clears the threshold that keeps accepted answers 97% right (`predict.low_conf` = 0.932). Photographers are split by user, so nobody's photos are in both training and test. v0.2 was scored only on the species it knew. 90% of field-test photos were posted after BioCLIP 2's pretraining snapshot and score the same (85.0%), so pretraining didn't inflate the numbers (`birdclf leakage`). Reproduce with `birdclf evaluate --set all`; the details are in [MODEL_CARD.md](MODEL_CARD.md).</sub>

## How it works

```mermaid
flowchart LR
    A[Photo / RAW / video frame] --> B[YOLO11x<br/>bird detector<br/>+ tiles for small birds]
    B -->|every bird, padded square crop| C[BioCLIP 2 ViT-L/14<br/>fine-tuned]
    C --> D[Linear head<br/>calibrated softmax]
    D --> E[Top-k species + confidence<br/>below 0.932: flagged for review]
```

- **Same crop for training and prediction.** Training photos are cropped by the same detector and crop function that prediction uses. The model never sees a framing at prediction time that it didn't train on.
- **Chosen by measurement.**
  - The detector, YOLO11x, was picked on 170 labelled photos of my own.
  - The backbone, BioCLIP 2, won a bake-off against EVA-02 and DINOv2.
  - The fine-tuned model had to beat its own frozen probe on the field test to be accepted.
- **Fine-tuning recipe:**
  - The head starts from a linear probe (LP-FT).
  - Layer-wise learning-rate decay, plus a weight average (EMA).
  - Field-condition augmentation: blur, distance, JPEG, occlusion.
  - 12 epochs, about 7.5 h on an RTX 5080. It can stop and resume at any point.
- **Honest test set.** iNaturalist photos weighted to look like my own shots: small, blurry, backlit, cut-off birds. Taken from observers who aren't in the training data.
- **Review tools.** `pipeline` filters out non-bird photos, classifies every bird in a trip folder and builds a browsable report. Doubtful birds are flagged.

See **[ARCHITECTURE.md](ARCHITECTURE.md)** for the design and the reasoning behind it.

## Quickstart

```bash
cd image-classifier-model
pip install -e ".[dev]"          # Python 3.11+
birdclf setup                    # download the models into models/ (the only step that goes online)
birdclf predict path/to/photos   # every bird boxed and named, with an HTML report
```

Classification needs only `models/`. To build or improve the model yourself, see **[training/README.md](training/README.md)**: the full recipe, with run times, as four resumable scripts.

The web app calls the model through a small FastAPI service. It is described in **[SERVICE.md](SERVICE.md)**, and `docker compose` builds it from `Dockerfile.service`.

`python -m birdclf <command>` works too, even without installing the package.

## Classify a folder of photos

```bash
birdclf predict path/to/photos               # every photo in the folder
birdclf predict path/to/photos --limit 100   # a quick look: 100 photos spread through the folder
```

- **Which files:** `predict` reads the photos at the top level of the folder (JPEG, PNG, Fujifilm RAF), not subfolders.
- **Speed:** about 0.6 s per photo on the GPU; 1,936 photos took 19 min.
- **Safety:** your photos are only read, never changed, and nothing goes online.

When it finishes it prints the report's path. Each run gets its own folder:

```
outputs/runs/<date_time>_predict_<N>-images_<folder>/
  report.html    open this: summary, tabs (Confident / Needs review / No bird), search,
                 every photo with numbered boxes and every bird's top-5 guesses
  results.json   the same results for programs: every photo and every detected object
  results.txt    the same as plain text
  images/        NNN_<photo>.jpg previews with the boxes drawn; NNN_<photo>_birdK.jpg crops
  run.json  config.json  log.txt    how the run went and the exact settings used
```

The report's "original ↗" links open the full photo. If the report is opened on another machine than the one that ran it, `[report] path_map` in `configs/local.toml` rewrites the photo paths.

### What's in results.json

One file per run, with an entry for every photo and, inside it, every object found:

```json
{
  "meta":    { "source": "/photos/trip", "model": "imageomics/bioclip-2 (fine-tuned)",
               "low_conf": 0.932, "seconds": 1122.5, ... },
  "summary": { "images": 1936, "birds": 3069, "confident": 1945, "review": 1124,
               "no_bird": 219, "not_bird_boxes": 107, "species": [{"name": ..., "count": ...}] },
  "items": [
    { "name": "DSCF0437.JPG", "path": "/photos/trip/DSCF0437.JPG", "size": [6240, 4160],
      "status": "ok",
      "birds": [
        { "n": 1, "found": true, "det_conf": 0.868, "box": [3407.0, 1905.8, 3667.4, 2156.1],
          "top": [ { "label": "Stelgidopteryx_serripennis",
                     "name": "Northern Rough-winged Swallow (Stelgidopteryx serripennis)",
                     "prob": 0.9796 }, ... 4 more ],
          "review": false, "not_bird": false, "bird_prob": null,
          "crop": "images/003_DSCF0437_bird1.jpg" },
        { "n": 2, ... } ] } ] }
```

| Field | Meaning |
|---|---|
| `status` | `ok`: every bird named confidently. `review`: at least one bird below `low_conf`. `nobird`: nothing that's a bird |
| `found` | `false` means no bird was detected, and `top` is a guess for the whole frame |
| `box` | `[x1, y1, x2, y2]` in the original photo's pixels |
| `det_conf` | the detector's confidence that the box is a bird |
| `top` | the 5 best species: `label` (scientific, with an underscore), `name` (common and scientific), `prob` (calibrated: 0.97 means right about 97% of the time) |
| `review` | the top guess is below `predict.low_conf` (0.932), so check it |
| `not_bird`, `bird_prob` | the not-a-bird check rejected this box (leaf, post, branch...), with its bird probability. Rejected boxes are left out of every count |

### Whole trips and spreadsheets: `pipeline`

`birdclf pipeline <folder>` does three things in turn:
1. Scores every photo in the folder and its subfolders for "contains a bird".
2. Classifies the photos that pass, plus any videos, into **`outputs/predictions.csv`**. It's resumable: rerun it and only new files are processed.
3. Builds a gallery, `outputs/report.html`.

`predictions.csv` has one row per bird per photo or video frame:

| Column | Meaning |
|---|---|
| `file`, `time_sec` | the photo, or the video and the frame's time in seconds |
| `bird_idx`, `det_conf`, `bird_found` | which bird in the frame, detector confidence, whether a bird was detected |
| `top1`/`p1` … `top3`/`p3` | the 3 best species and their probabilities |
| `review_id` | set when the frame was doubtful; a copy is saved in `outputs/doubtful/` |

## Commands

**Classify your photos**: offline; your photos are only read, never changed.

| Command | What it does |
|---|---|
| `setup` | Download every model the config uses into `models/`. It's the only command that goes online to Hugging Face |
| `predict [folder] [--limit N] [--no-report]` | Classify a folder (default `data/samples/`); writes `outputs/results.txt` and an HTML report (`report.html`: every bird boxed and labelled with its top species) in the run folder, `outputs/runs/<date_time>_predict_<N>-images_<folder>/` |
| `filter [folder]` | Score photos for "contains a bird" and write `excluded.txt` and `not_birds.html` |
| `batch [folder]` | Classify a whole trip folder into `outputs/predictions.csv` (resumable) |
| `report` | Build an interactive `outputs/report.html` gallery from the predictions |
| `pipeline [folder]` | `filter` → `batch` → `report` |

**Build and measure the model** ([training/README.md](training/README.md)): reads and writes `training/`, and puts the finished model in `models/`.

| Command | What it does |
|---|---|
| `fetch [--focus] [--limit N]` | Download iNaturalist photos and crop them to the bird (`training/data/processed/crops/`); resumable |
| `check [--remove-small]` | Remove corrupt downloads and report species with too few photos |
| `build-testset` | Build the field-like test set: keep the candidate test photos that look like the photos in `[testset] reference_folders`. The hardest third becomes `field_hard` |
| `bakeoff` | Compare the `[bakeoff] backbones` with frozen-feature linear probes; writes `training/outputs/bakeoff.json` |
| `train [--mode finetune\|probe] [--epochs N]` | Fine-tune the backbone (default). It saves every 15 min and on Ctrl-C, and the same command resumes. `--mode probe` fits a linear head on cached features instead |
| `evaluate [--set S] [--calibrate] [--model F] [--skip-done]` | Accuracy, accuracy at coverage, weakest species and confusions per test set (`val`, `field_test`, `field_hard`, `cub`). `--calibrate` fits the confidence temperature. Writes `training/outputs/metrics.json` |
| `wise [--alphas A,B]` | WiSE-FT: blend fine-tuned and pretrained weights, choosing α on half the field test |
| `leakage` | Field-test accuracy on photos BioCLIP 2 can't have seen in pretraining |
| `detcheck build\|score\|sweep\|extend\|nobird` | Detector check set from your photos: label candidate boxes, score or sweep detection settings, or train the not-a-bird check |

### Every run is recorded

Each command gets its own folder, `outputs/runs/<YYYY-MM-DD_HHMMSS>_<command>/`, containing:
- `log.txt`: everything it printed
- `run.json`: the command, start and end time, duration, and status (ok / failed / stopped)
- `config.json`: the exact settings it ran with
- copies of the result files it wrote, such as `metrics.json`, `bakeoff.json` and HTML reports
- `report.html`, a readable page of the results. `predict` and `detcheck score` write their own. For `evaluate` and `bakeoff` it is built from `metrics.json` / `bakeoff.json`, and `python -m birdclf.review.run_report <run folder>` rebuilds it

`outputs/runs/runs.tsv` lists every run, one line each.

## Configuration

Only `birdclf setup` downloads models. Every other command runs with Hugging Face offline (`[privacy] hf_offline`), so cached models are never re-checked or silently updated.

Defaults live in [`configs/default.toml`](configs/default.toml). These include confidence thresholds, crop settings, training hyperparameters, and fetch filters.

For personal settings, copy `configs/local.example.toml` to `configs/local.toml`, which is gitignored. Any key you set there overrides the default. For example, set `photo_folder` once and `filter`, `batch`, and `pipeline` work without arguments.

## Project layout

```
configs/              default.toml (committed), local.toml (personal, gitignored)
src/birdclf/          classification: everything `predict` / `batch` / `pipeline` use
  cli.py              command-line entry point (classification and training commands)
  paths.py            every file location in one place
  runs.py             records every command run in outputs/runs/
  predict.py  batch.py         classify photos; whole folders into a CSV
  detection.py  nobird.py      find birds (YOLO11x); reject leaves, posts, sticks
  model.py  features.py  classifier.py  verify.py  imaging.py  labels.py  setup_models.py
  review/             HTML reports: predict report, gallery, not-birds page, run pages
  service/            the FastAPI service the web app calls (see SERVICE.md)
  training/           building and measuring the model (not needed to classify)
    fetch.py  prepare.py  check.py     iNaturalist download and bird crops
    test_sets.py  quality.py           field-like test set
    train.py  finetune.py  augment.py  probe and fine-tuning
    bakeoff.py  evaluate.py  wise.py  leakage.py  detcheck.py  nobird_train.py
tests/                pytest suite (runs without model weights)
Dockerfile.service    the model service image; docker/stage.sh copies the weights in
models/               gitignored: the models classification loads
data/samples/         gitignored: example photos, the default input for `predict`
outputs/              gitignored: results and run records (outputs/runs/)
training/             training workspace: README.md and scripts/ (committed);
                      data/, models/, outputs/ (gitignored; see training/README.md)
```

## Development

```bash
pytest          # fast unit tests, no GPU or model weights needed
ruff check .    # lint
ruff format .   # format
```

See [MODEL_CARD.md](MODEL_CARD.md) for the data, intended use, and limitations.
