# Architecture

This document explains how `birdclf` is built and why. It covers the v0.3 redesign: what was
wrong with the first version, what replaced each part, and how the results are kept honest.
For commands see the [README](README.md); for data, intended use and limitations see the
[model card](MODEL_CARD.md).

**Goal:** identify US and Canada bird species in *my own camera photos*. Those are often small,
distant, soft, backlit or partly hidden birds, not the clean portraits most datasets are made of.
When a shot is too poor to call, the model should **flag it for review instead of guessing**.

**Targets:**
- About 93% top-1 on cropped held-out validation photos.
- About 97% accuracy on the photos it auto-accepts in a field-like test set.

---

## 1. The pipeline at a glance

```mermaid
flowchart TB
    subgraph Data["Training data (birdclf fetch / prepare)"]
        I[iNaturalist<br/>research-grade, US + Canada,<br/>open licenses] --> S{Observer hash<br/>split}
        S -->|~75%| TR[train]
        S -->|~12%| VA[val]
        S -->|~13%| TE[test candidates<br/>uploaded 2021+]
        TR & VA --> P[Same bird detector + crop<br/>used at prediction time]
        P --> C[Context crops<br/>+ bird box]
    end

    subgraph Test["Field-like test set (birdclf build-testset)"]
        U[My photos<br/>quality stats only] --> W[Domain weights]
        TE --> Q[Quality scoring] --> W --> FT[field_test<br/>+ field_hard]
    end

    subgraph Model["Model (bakeoff / train)"]
        C --> B[Bake-off: 3 frozen backbones<br/>+ linear probe] --> F[Fine-tune winner<br/>with field augmentations]
    end

    subgraph Predict["Prediction (birdclf predict / batch)"]
        X[Photo / RAW / video frame] --> D[YOLO11x bird detector<br/>+ tiled 2nd pass] --> K[Square crop per bird] --> M[Fine-tuned model<br/>+ flip / pad averaging] --> T[Calibrated confidence] --> R{≥ low_conf?}
        R -->|yes| A[Species]
        R -->|no| V[Flag for review]
    end

    F --> M
    FT -.measures.-> M
```

Everything in the prediction path runs locally. See [§8 Privacy](#8-privacy-what-goes-online).

---

## 2. Why v0.2 was replaced

v0.2 was a quick, cheap baseline:
- YOLOv8m found the most prominent bird.
- Frozen **DINOv2-base** turned the crop into features.
- A **linear layer** picked one of 1,223 species.

It scored **69.0% top-1 / 86.2% top-5** on validation photos. That was a useful baseline, but it couldn't reach the goal:

| Problem | Effect | v0.3 fix |
|---|---|---|
| **Training didn't match prediction.** The head was trained on uncropped iNat photos (resize, then center crop), but at prediction time it saw YOLO crops with gray padding. | The model saw differently framed images at prediction time than in training, and accuracy on real use was never measured. | Training uses crops made by **exactly the same function** as prediction (§4). |
| **Little data:** about 45 photos per species, at 500 px. | Not enough examples for look-alike species, and small birds lost detail. | 400 photos per species at 1024 px (§3). |
| **General-purpose features, frozen.** DINOv2 was never trained to tell birds apart, and a linear layer can't fix that. | A linear probe on a ViT-B levels off around 70% for 1,200 look-alike classes. | Compare bird-aware backbones, then **fine-tune** the best one end to end (§5). |
| **Wrong area.** The iNat place used included Mexico, Central America and the Caribbean. | Tropical euphonias, wood-rails and hummingbirds took up much of the confusion list. | US + Canada only, plus at least 50 observations per species (drops vagrants). |
| **Small birds were missed.** In a 6000×4000 frame, a small bird is about 20 px at the detector's resolution, and only one box was used. | Missed or wrong crops on exactly the hard shots. | Tiled second detection pass, every bird in the frame classified (§6). |
| **Measured on easy photos only.** Validation photos are tightly framed iNat images. | The headline number said little about my photos. | A field-like test set built to match my photos (§7). |

---

## 3. Training data

**Source.** iNaturalist research-grade observations: at least two identifiers agree on the species. That gives trustworthy labels without hand-labeling, even for imperfect shots.

| Setting | Value | Why |
|---|---|---|
| Area | iNat places `1,6712` (US, Canada) | Matches where I photograph |
| Species | at least 50 research-grade observations (854 species) | Drops vagrants with too few photos to learn from |
| Photos per species | 400 train/val, 1024 px ("large") | Enough examples for look-alikes, enough pixels for small birds |
| Licenses | CC0, CC-BY, CC-BY-NC, checked per photo | Open data only; non-commercial use (see model card) |

**Split by photographer, not by photo.** Each observer's login is hashed into one of three buckets: train (~75%), val (~12%) and test (~13%). One person's photos never land on both sides, so the model can't score well just by recognizing a photographer's camera, location or style. Only the hash is stored, never the login.

**Reproducible.** `training/data/raw/inat/manifest.tsv` lists every photo used: species, observation and photo IDs, license and URL. The dataset can be downloaded again from it.

**Crops instead of full photos** (`birdclf prepare`, run per species during `fetch`):
- The same detector and box geometry used at prediction time finds the bird.
- A **loose context crop** is saved: the bird box plus 50% margin, 448 px. The exact bird box inside that crop goes to `crops.tsv`.
- The original download is deleted, so the full set fits in about 18 GB.

The extra margin lets training **re-crop the bird differently on every pass** (§5), instead of baking in one fixed crop. If no bird is detected, the full image is kept and flagged, the same fallback prediction uses.

---

## 4. One crop function for training and prediction

The most important design rule is that **training and prediction must crop the bird the same way.**

`detection.py` owns the geometry, and both `prepare` (training) and `predict` call it:
- **Square box** around the bird, with a margin of 20% of the box's longer side.
- **Shifted inside the frame** instead of clipped and padded with gray bars. Gray bars were a training/prediction mismatch in v0.2.
- **Cropped from the full-resolution image**, then resized to the model input size (336 px).

At evaluation time the training data uses this same deterministic crop. So the validation number measures what prediction actually does.

---

## 5. Choosing and training the model

### 5.1 Bake-off: compare backbones before committing

Fine-tuning a large model takes many hours, so the backbone is chosen first with a cheap test. Each candidate is frozen, embeds the training crops, and gets the same linear probe (`birdclf bakeoff`, results in `training/outputs/bakeoff.json`):

| Candidate | Why it's in the running |
|---|---|
| `facebook/dinov2-base` (ViT-B/14) | The v0.2 baseline; a strong general-purpose model. The yardstick. |
| `timm/eva02_large_patch14_clip_336.merged2b_ft_inat21` (ViT-L/14, 336 px) | Already fine-tuned on **iNat2021**: 10,000 species, about 1,500 of them birds. Expected front-runner. |
| `imageomics/bioclip-2` (ViT-L) | A CLIP model trained on biology images (the Tree of Life). Bird-aware from a different angle. |

**The leakage problem.** EVA02 has already seen iNat2021's photos, which were all uploaded before 2021. If our validation or test photos include those, EVA02's score is inflated and the bake-off is rigged in its favor. Two guards prevent that:
- **Bake-off:** the winner is picked on validation photos from observations **created in 2021 or later**. iNat observation IDs increase over time, and ID ≥ 67,400,000 means created 2021-01-01 or later.
- **Field-like test set:** test candidates are downloaded only from observations created 2021-01-01 or later (`fetch.test_created_after`).

### 5.2 Fine-tuning the winner

`birdclf train --mode finetune` trains the whole network, not just the last layer, on the crops (`finetune.py`, settings in `[finetune]`):

| Choice | Setting | Why |
|---|---|---|
| Learning rates | backbone 2e-5, head 1e-3, **layer-wise decay 0.75** | Lower layers hold general visual features worth keeping; top layers and the new head adapt most |
| Schedule | 12 epochs, 1 warmup epoch, cosine decay, AdamW (wd 0.05) | Standard, stable recipe for fine-tuning vision transformers |
| Batch | 16 × 4 gradient accumulation = 64 effective | Fits a ViT-L at 336 px in 16 GB with bf16 and gradient checkpointing |
| Regularization | label smoothing 0.1 | Look-alike species make overconfident labels harmful |
| Safety | full state saved every epoch; resumes on its own | A multi-hour run can survive interruptions |
| Out of memory | `freeze_blocks` freezes the first N blocks | Fallback for smaller GPUs |

The best epoch by validation top-1 is saved to `models/bird_model.pt`, together with class names, input size and the calibration temperature.

### 5.3 Field-condition augmentation

Training crops are degraded on the fly (`augment.py`, `[augment]`) to look like real camera problems:

| Augmentation | Simulates |
|---|---|
| Box jitter: margin 5–40%, ±10% shift, ±10° rotation | The detector boxing a little differently each time |
| Gaussian blur (p 0.3) | Missed focus, motion blur, heat haze |
| Downscale, then upscale (p 0.3, to as little as 25%) | A distant bird with few pixels |
| JPEG re-compression (p 0.3) | Camera and phone compression |
| Random erasing (p 0.25) | Branches, leaves or reeds in front of the bird |
| Flip, color and exposure jitter | Pose and lighting variety, backlighting |

At evaluation time there's no augmentation, just the deterministic crop from §4.

---

## 6. Prediction

`birdclf predict` / `batch` (`predict.py`, `detection.py`, `[predict]`, `[detection.crop]`):

1. **Load** JPEG, Fujifilm RAW (`.RAF`) or video frames (one every 2 s).
2. **Detect** birds with YOLO11x at 1280 px and a low confidence threshold (0.1). If the full frame finds nothing, a **second pass runs on overlapping 2×2 tiles** and the boxes are mapped back. That catches small, distant birds.
3. **Classify every bird** in the frame, up to 10, each with its own crop (§4). The detector and every setting below were chosen by measurement, not by guess (see *Detector check* below):
   - **YOLO11x** instead of YOLOv8m. It is stronger on cluttered branches, blurry birds and close-ups.
   - Boxes are ordered by detector confidence. Ordering by confidence × area let a large, low-confidence branch box outrank the real bird.
   - A box more than 70% inside an earlier box is the same bird and is dropped.
   - Every bird after the first needs at least 0.5 confidence.

#### Detector check: how the detector was chosen

`birdclf detcheck` measures detection on my own photos: the 150 oldest in my reference folder plus the 20 samples.
- **Candidate boxes:** each detector runs at a very low threshold, on the full frame and on 2×2 tiles, so nearly every possible bird gets a box.
- **Labelling:** the candidates are packed 30 to a contact sheet and labelled *bird / part-or-duplicate / not a bird / unsure*. This was done with a vision-language model; a hand spot-check agreed on 29 of 30. The total is 978 labelled boxes, plus a few birds found by eye that no detector boxed.
- **Sweep:** `detcheck sweep` replays about 16,000 combinations from cached detections in about a minute: 4 detectors (YOLOv8m, YOLO11x, YOLO26x, RT-DETR-X) × confidence × tiling × duplicate handling × an optional image-text "is it a bird?" check. Settings are chosen on the even-numbered photos and reported on the odd ones, so the reported numbers aren't flattered by the search.
- **New boxes:** boxes a new detector produces that nobody has labelled yet are sent back for labelling (`detcheck extend`) before the final sweep.

| All 170 photos | YOLOv8m, original | YOLOv8m, tuned | **YOLO11x (chosen)** |
|---|---|---|---|
| Photos with a false box | 19 | 10 | **3** |
| Stick / branch boxes | 20 | 9 | **2** |
| Part-of-a-bird / duplicate boxes | 4 | 1 | **1** |
| First box is a real bird | 92.3% | 95.9% | **98.8%** |
| Birds found | 78.2% | 78.2% | **83.6%** |

On the 85 held-out photos YOLO11x has 1 false-box photo, 99.2% of boxes are birds, and 88.2% of birds are found.

What didn't make the cut, and why:
- **The image-text check (`verify.py`).** The box is letterboxed onto grey and compared with prompts for birds and for branches, twigs, buds, bark, stumps, rocks, water and feathers. It separates labelled birds from non-birds very well (AUC 0.97–0.99) and halves YOLOv8m's false boxes. On top of YOLO11x it adds nothing, so it is off. It stays available as `min_birdness`.
- **Growing a box to cover both overlapping boxes ("union").** This was meant to fix part-boxes, but it merged neighbouring birds, so it scored worse.
- **Always scanning tiles, or a lower threshold for extra birds.** Both find a few more birds in flocks but bring back part-boxes and sticks.
- **What's still missed:** mostly tiny birds in flocks, and birds far out of focus in flight. That is the remaining case for fine-tuning a detector on bird-specific data.
4. **Test-time augmentation:** average the probabilities over 4 crops: two margins (10% and 25%), each also mirrored. This smooths out an unlucky crop.
5. **Calibrate** with temperature scaling. A single temperature is fitted on validation (`evaluate --calibrate`), so that "0.9" means right about 90% of the time.
6. **Abstain when unsure.** If the top-1 probability is below `low_conf`, the photo is flagged for review. `low_conf` comes from the field-like test set: the threshold where auto-accepted predictions reach about 97% accuracy.

7. **Report every run.** Each `predict` run writes its own folder, `outputs/runs/<date_time>_predict_<N>-images_<folder>/`, which works offline and can be moved or zipped. It holds:
   - `report.html`: a summary, a species list, filters for "needs review" and "no bird", and search. Each photo is shown with numbered bird boxes, the crop the model classified, and the top guesses with probability bars.
   - `results.json` and `results.txt`
   - `images/`

---

## 7. Measuring honestly: the field-like test set

Validation photos are mostly clean iNat portraits, so a high validation score says little about real shots. The test set is therefore **built to look like my own photos**, automatically and without labeling anything by hand (`birdclf build-testset`, `data/test_sets.py`).

1. **Candidates.** For each species, about 80 full-resolution photos (up to 2048 px) from **test-bucket photographers** (no overlap with training), uploaded 2021 or later. **Every** photo of an observation is used, not just the first. Secondary photos are more often the distant or obstructed record shots.
2. **Score each image** with the same detector (`quality.py`):
   - bird size in the frame
   - detector confidence
   - sharpness (Laplacian variance inside the box)
   - exposure (bird compared with the background, so backlighting shows)
   - contrast
   - whether the bird touches the frame edge
   - number of birds
3. **Score my photos the same way.** Up to 1,500 of my own photos, read-only. Only these numbers are used; the images themselves are never trained or tested on.
4. **Reweight to match.** A small logistic regression learns to tell my photos from iNat candidates using those features. Its odds, p / (1 − p), estimate how much more likely a given photo is to look like mine (the density ratio p_mine(x) / p_iNat(x)). Candidates are then drawn by that weight (weighted sampling without replacement, weights clipped to 0.05–20).
5. **Exclude clean portraits.** A shot is excluded if the bird fills more than 35% of the frame **and** it's sharper than the median.
6. **Keep 20 per species.** Rejected candidates are deleted right away.
7. **`field_hard`** is the hardest third: rank-averaged badness of small, soft, low-confidence, badly exposed (backlit counts double) or cut-off birds. It's reported separately, so progress on bad shots is visible.
8. **Check the match.** `training/outputs/test_set_match.html` puts histograms of my photos, `field_test` and the training set side by side.

**CUB-200-2011** is a secondary check only. Its photos are mostly clean Flickr shots, but it has hand-drawn bird boxes, which measure the detector (recall and IoU). Its class names are mapped to current iNat species, with an override table for renamed and split species.

### Metrics (`birdclf evaluate --set val|field_test|field_hard|cub|all`)

Every set runs through the real prediction pipeline on uncropped images:
- **Top-1 / top-5**
- **Bird found rate:** how often the detector finds a bird at all
- **Accuracy at coverage:** accuracy on the 50/80/90/100% most confident predictions. This is the number that matters for a review workflow.
- **Confidence needed for 97% accuracy**
- **Weakest species**

### Acceptance rule

The fine-tuned model replaces the frozen probe only if:
- it beats the best bake-off probe on `field_test` top-1,
- it beats it on `field_hard` accuracy at coverage,
- and it doesn't get worse on CUB.

Every step is compared against `training/outputs/metrics_baseline.json`.

---

## 8. Privacy: what goes online

**My photos never leave the machine.** Detection, classification, quality scoring and reports all run locally on the GPU or CPU. The only network traffic is downloading:

| What | From | What's sent |
|---|---|---|
| Training and test photos | iNaturalist API + photo CDN | Search filters (species, place, license, date) |
| CUB class-name lookups (once, then cached) | iNaturalist API | Bird common names |
| Model weights (`setup`, first use) | Hugging Face, Ultralytics | Model names |
| Python packages | PyPI / PyTorch index | Package names |

Telemetry is off: Ultralytics `sync=false`, `HF_HUB_DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1`. Only `birdclf setup` may contact Hugging Face. Every other command sets `HF_HUB_OFFLINE=1` (`[privacy] hf_offline`), so cached weights are never re-checked or replaced by a newer upload, and a missing model fails with a hint to run `setup` rather than downloading on its own. Ultralytics' start-up "am I online?" DNS probe is switched off too (`YOLO_OFFLINE=1`). **Verified:** a full `predict` run with a Python audit hook that blocks and logs every socket connection and DNS lookup made **0 network attempts**.

**Which models, and why they're trusted:** every Hugging Face model comes from the official account of a known publisher (Meta, timm, Imageomics/OSU, Apple). Weights are safetensors where the publisher offers them, and nothing runs code from the Hub (`trust_remote_code` is never used). YOLO weights come from Ultralytics' official releases. **Your photos are never deleted or changed:** the commands that read them (`predict`, `filter`, `batch`, `pipeline`, `report`) only write into `outputs/`, and `tests/test_photos_untouched.py` checks every byte and timestamp of a photo folder before and after.

---

## 9. Development environment

- Python 3.12, PyTorch 2.11 + CUDA 12.8, trained and tested on an RTX 5080 (16 GB), on Linux and Windows (WSL2).
- **Everything resumes:** `fetch`, `prepare`, `build-testset` and fine-tuning all pick up where they stopped.
- **Tests run without weights or a GPU:** `pytest`, `ruff check .`

---

## 10. What's next

- **Location and season prior.** Weighting predictions by which species occur where and when (eBird or iNat frequency for the trip's region and month) is the next big accuracy gain once the image model itself plateaus.
- **Look-alike loop.** `batch` finds species pairs the model confuses, and `fetch --focus` downloads more photos of exactly those.

## Status

v0.3 is BioCLIP 2 fine-tuned on 254k bird crops for 854 US + Canada species.
- **Field test:** 85.1% top-1 (v0.2: 64.6%), and 72% of field-like birds named at 97% accuracy (v0.2: 12%).
- **Acceptance check:** it beat the BioCLIP 2 probe on all three criteria.
- **Details:** the results and limitations are in [MODEL_CARD.md](MODEL_CARD.md).
