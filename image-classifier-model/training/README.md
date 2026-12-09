# Training

Everything needed to build the bird model again: the recipe, the scripts and, on disk, the data and results of the v0.3 run. **None of it is needed to classify photos.** Classification only loads `models/`, which training writes into at the end.

## What's in this folder

```
training/
  README.md          this guide (committed)
  scripts/           the recipe as four resumable scripts (committed)
  data/              gitignored
    raw/inat/          manifest.tsv (every photo used: id, license, URL), field_test/ photos,
                       field_hard.txt, test scores; train/ and val/ hold only empty folders,
                       because originals are deleted once cropped
    processed/crops/   253k train + 41k val bird crops (448 px) + crops.tsv
    processed/embeddings/  frozen features per backbone, for bakeoff and probes
    processed/wise_cache/  field-test crops, so wise / leakage skip the detector
    cub/               CUB-200-2011, the independent test set (1.2 GB)
    detcheck/          170 of my photos with labelled detector boxes, which
                       chose the detector and trained the not-a-bird check
    cub_to_inat.json   CUB class -> iNat species
  models/            gitignored (6.1 GB)
    bird_model_last.pt           full fine-tuning state (resume point), 4.9 GB
    bird_model_uncalibrated.pt   the fine-tuned model before calibration
    probe_imageomics__bioclip-2.pt   linear probe: the fine-tune's starting head and baseline
    classifier_inat.pt, dinov2-base/ the v0.2 model (fallback if models/bird_model.pt is missing)
  outputs/           gitignored: results and logs
    metrics_baseline.json  metrics_finetuned.json  metrics_probe_bioclip2.json
    bakeoff.json  finetune_log.csv  wise_sweep.json  leakage.json  test_set_match.html
    *_run.log              logs of each step
```

Shared with classification, in `models/`: `hf-cache/`, which also holds EVA-02 (used only by the bakeoff), `common_names.json`, the detectors, and `nobird_head.pt`. Every command run, training included, is recorded in `outputs/runs/`.

## Before you start

- A CUDA GPU. The run below used an RTX 5080 (16 GB). It also needs about 60 GB of free disk.
- `birdclf setup` downloads every model the config names. It's the only step that uses Hugging Face; everything after runs offline.
- `[testset] reference_folders` in `configs/local.toml` must point at a folder of your own camera photos (read-only). The test set is built to look like them.
- Settings live in `configs/default.toml`, in `[fetch]`, `[prepare]`, `[testset]`, `[bakeoff]`, `[model]`, `[finetune]`, `[augment]` and `[wise]`. The values there are the ones v0.3 used.

## The recipe

Run each script in the background and watch its log. Every step is **resumable**: stop it, and run the same script again to continue.

| Step | Script | Time (v0.3) | Produces |
|---|---|---|---|
| 1. Data | `scripts/1_data.sh` | ~10 h (download ~6 h, test set ~4 h, baseline ~1 h, bakeoff ~1 h) | crops, `field_test` / `field_hard`, `metrics_baseline.json`, `bakeoff.json` |
| 2. Fine-tune | `scripts/2_train.sh` | ~7.5 h | `models/bird_model.pt` (best epoch), `finetune_log.csv` |
| 3. Evaluate | `scripts/3_evaluate.sh` | ~2.3 h | calibrated `models/bird_model.pt`, `metrics_finetuned.json`, `metrics_probe_bioclip2.json` |
| 4. Extras (optional) | `scripts/4_extras.sh` | ~1.5 h | `wise_sweep.json`, `leakage.json` |

```bash
cd image-classifier-model
setsid nohup bash training/scripts/1_data.sh >> training/outputs/data_run.log 2>&1 &
grep -E '^===' training/outputs/data_run.log      # which step, and did it finish (=== ALL DONE)?
tail -n 3 training/outputs/data_run.log           # progress inside the step
```

Between steps 1 and 2, set `[model] backbone` to the bake-off winner. Pick it by the `val_post2021` column, which uses photos newer than any backbone's pretraining.

**Pausing.** `pkill -f '[b]irdclf'` stops the running step cleanly. Fine-tuning finishes its current step, saves, and resumes at the exact photo. The `[b]` keeps `pkill` from matching itself. The download and test-set build skip the species they've finished. Evaluation skips finished test sets.

## Accepting a new model

The new model replaces the old one only if it beats the comparison model on all three measures:
- `field_test` top-1,
- `field_hard` accuracy at coverage (`acc@80`),
- and no drop on CUB.

The comparison model is the BioCLIP 2 probe, or the current `models/bird_model.pt` when you're retraining. Then:
1. Set `[predict] low_conf` to the value `evaluate --calibrate` prints. That's the confidence that keeps accepted answers 97% right on `field_test`.
2. Update the results in the top-level README and the MODEL_CARD.

Keep the previous `models/bird_model.pt` (rename it, or move it into `training/models/`) until the new one has been accepted.

## Common changes

- **More photos of look-alike species:** `birdclf batch` writes `outputs/focus_species.json`. Then run `birdclf fetch --focus`, then steps 2–3.
- **Different region or species list:** change `[fetch] place_id` / `min_obs`, then run all four steps. Crops and caches for removed species are simply not used.
- **Try another backbone:** add it to `[bakeoff] backbones`, then run `birdclf setup` and `birdclf bakeoff`.
- **Retrain the not-a-bird check after labelling more boxes:** run `birdclf detcheck extend`, label the new sheets in `training/data/detcheck/labels.txt`, then run `birdclf detcheck nobird`. It prints how many birds are lost and non-birds removed at each cut-off. The rule itself is `nobird.is_not_bird`.
- **Regenerating the data:** `training/data/raw/inat/manifest.tsv` lists every training photo with its URL and license, so the crops can be rebuilt from it.

## Where the code is

`src/birdclf/training/`. Each module starts with a docstring explaining what it does and why. Begin with `finetune.py`, the recipe itself, and `test_sets.py`, which explains how the field-like test set is built. The design reasoning is in [ARCHITECTURE.md](../ARCHITECTURE.md).
