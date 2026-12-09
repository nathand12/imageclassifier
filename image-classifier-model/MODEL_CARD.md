# Model card: birdclf v0.3 (BioCLIP 2, fine-tuned)

## Model
- **Backbone:** the image tower of [`imageomics/bioclip-2`](https://huggingface.co/imageomics/bioclip-2) (ViT-L/14, 224 px, MIT license). It is fine-tuned end to end, with all 304.6M parameters trainable.
- **Head:** one linear layer over the 768-d image embedding, with a softmax over 854 species. The probabilities are calibrated with a temperature of 0.816, fitted on the validation crops.
- **Detector:** YOLO11x (COCO "bird" class, Ultralytics, AGPL-3.0).
  - Settings: 1280 px, confidence ≥ 0.1, plus a 2×2 tiled pass when the full frame finds nothing.
  - Up to 10 birds per photo. Each bird is cropped to a padded square and classified separately, with test-time augmentation: 2 pads × horizontal flip.
  - The detector and its settings were chosen on 170 labelled photos of my own (`birdclf detcheck`). It boxes a non-bird in 3 of the 170.
- **Artifact:** `models/bird_model.pt` (1.2 GB). It holds the weights, class names, input size, normalization and temperature, so prediction needs no other file. `training/models/bird_model_uncalibrated.pt` is the same model before the temperature was set.

## Training
- **Recipe:**
  - **LP-FT:** the head starts from a linear probe fitted on the frozen BioCLIP 2 features (89.6% val top-1), so the first updates don't disturb the pretrained features.
  - AdamW: backbone learning rate 2e-5 with layer-wise decay 0.75, head 1e-3, weight decay 0.05.
  - 1 warm-up epoch, then cosine decay. Label smoothing 0.1.
  - Effective batch 64 (16 × 4 accumulation), bf16, 12 epochs.
  - The run took about 7.5 h on an RTX 5080 and was stopped and resumed 3 times, each resume exact.
- **Augmentation, to imitate field conditions:**
  - re-crop jitter: pad 0.05–0.4, centre shift ±10%
  - rotation ±10°
  - blur (p 0.3)
  - shrink and re-enlarge, like a distant bird (p 0.3, down to 25%)
  - JPEG artefacts (p 0.3)
  - random occlusion, like branches (p 0.25)
- **Checkpoint selection:** an EMA of the weights (decay 0.9998) was validated beside the raw weights after every epoch. The best was the **EMA after epoch 8**, at 91.71% val top-1. Epochs 6–12 all fell within 0.1 pt of each other, so training had converged.
- **WiSE-FT tried, not used:** blends of fine-tuned and pretrained weights (α = 0–1) were scored on the field test. α was chosen on half of it and checked on the other half. Accuracy rose steadily up to α = 1, the plain fine-tuned model: on the held-out half, α = 0.9 scored 85.1% top-1 and α = 1 also 85.1%, with field_hard acc@80 85.3% against 85.6%.
- **Backbone choice:** a bake-off of frozen-feature linear probes on the same crops gave BioCLIP 2 89.6%, EVA-02-L (iNat21) 89.2% and DINOv2-B 82.5%. BioCLIP 2 was also 3.5× faster than EVA-02.

## Data
- **Source:** iNaturalist research-grade bird observations from the United States and Canada (places 1 and 6712).
  - Species need at least 50 observations, and up to 400 photos are taken per species, at 1024 px.
  - Photo licenses are CC0, CC-BY and CC-BY-NC.
- **Split:** by observer. A hash of the observer's login sends each photographer to train, val or test (75 / 12 / 13%), so no one's photos appear in two splits.
- **Size:** 854 species, with 253,339 training crops (median 342 per species, minimum 37) and 40,840 validation crops.
- **Crops:** every photo is cropped by the same detector and crop function that prediction uses, so training and prediction see the same framing. 7.0% of training photos had no bird found and use the whole frame.
- **Field test (`field_test`):** 16,352 test-split photos, up to 20 per species.
  - They are full-size originals (up to 2048 px), all posted after 2021.
  - They were picked by importance weighting so that their quality statistics match my own camera photos: bird size, sharpness, exposure, contrast, cut-off birds, number of birds.
  - **`field_hard`** is the hardest third: 5,397 photos.
- **CUB-200-2011:** an independent dataset. 11,265 photos in 191 classes map onto the 854 species.

## Evaluation (`birdclf evaluate --set all`; full pipeline: detect, crop, classify)

| Set | Metric | v0.2 (DINOv2 probe) | BioCLIP 2 probe | **v0.3 fine-tuned** |
|---|---|---:|---:|---:|
| **field_test** | top-1 | 64.6% | 82.6% | **85.1%** |
| | top-5 | 82.9% | 91.3% | **92.8%** |
| | accuracy on the 80% most confident | 75.6% | 93.6% | **95.5%** |
| | share named at 97% accuracy | 12% | 62% | **72%** |
| **field_hard** | top-1 | 47.7% | 67.8% | **71.7%** |
| | accuracy on the 80% most confident | 57.4% | 81.2% | **85.2%** |
| | share named at 97% accuracy | 0% | 27% | **34%** |
| **val** | top-1 | 70.5% | 89.5% | **91.7%** |
| | share named at 97% accuracy | 23% | 84% | **90%** |
| **CUB** | top-1 | 74.9% | 89.5% | **89.9%** |
| | top-5 | 92.4% | 95.8% | **96.3%** |

v0.2 knew 715 of the 854 species and was scored only on those, so its column is flattering.

**Acceptance check:** the fine-tuned model replaces the probe only if it beats the probe on field_test top-1, beats it on field_hard accuracy at coverage, and doesn't get worse on CUB. **It passed:** +2.5 pt on field_test, +4.0 pt at 80% coverage on field_hard, and +0.4 pt on CUB top-1.

**Review threshold:** `predict.low_conf = 0.932` keeps accepted answers 97% right on field_test. With it, 72% of field-like birds are named automatically and the rest are flagged for review. On the easier validation crops the same 97% needs only 0.60, so the threshold is set from the field test.

## Intended use
A personal tool for sorting and identifying birds in my own photo library. It suggests candidates for a person to confirm. It is not an authoritative identification.

## Limitations
- **Closed set.** A species outside the 854 classes is always mapped to some known species. Use the confidence and the review threshold to catch these.
- **Look-alikes and rarities are the weak spots.** Examples:
  - Common vs Forster's Tern
  - female Cinnamon vs Blue-winged Teal
  - Sharp-tailed vs Pectoral Sandpiper
  - Taiga vs Tundra Bean Goose

  95 species have fewer than 100 training photos, and 27 have fewer than 50; these are mostly vagrants and escaped cage birds. Per-species test accuracy rests on at most 20 photos, so it is noisy.
- **Pretraining overlap was checked: no sign of leakage.** BioCLIP 2 was pretrained on TreeOfLife-200M, built from the GBIF snapshot of 2024-05-01, which includes iNaturalist photos (`birdclf leakage`).
  - 90% of field-test photos (14,719) come from observations created after June 2024, so BioCLIP 2 can't have seen them. They score 85.0% top-1, against 85.1% for the whole field test.
  - Comparing the same species, the photos it may have seen score −0.5 pt *lower* than the unseen ones (95% interval −4.0 to +2.8, 148 species).
  - So the headline numbers aren't inflated by pretraining memory.
- **CUB's labels predate some splits and lump some species.** Examples: "Winter Wren" photos include Pacific Wrens, and its "Frigatebird" class includes Great Frigatebirds. Its confident "errors" are partly label noise, so CUB isn't used for thresholds.
- **The detector misses** some tiny birds in flocks and some out-of-focus birds in flight. A missed bird is never classified.
- **Calibration:** the temperature was fitted on iNaturalist validation crops. On harder field photos the model is over-confident relative to that, which is why the threshold is taken from field_test.
- **Licenses:**
  - The training photos include CC-BY-NC images, so the model is for **non-commercial use only**.
  - BioCLIP 2 is MIT licensed.
  - YOLO11x is AGPL-3.0.
