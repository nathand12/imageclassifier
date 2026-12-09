#!/usr/bin/env bash
# Step 3, evaluate (~2.3 h): the fine-tuned model (calibrated, sets predict.low_conf), then its
# linear probe as the comparison for the acceptance check. Resumable: finished sets are skipped.
# Run in the background:  setsid nohup bash training/scripts/3_evaluate.sh >> training/outputs/eval_run.log 2>&1 &
source "$(dirname "$0")/common.sh"

# calibration rewrites models/bird_model.pt (temperature only): keep the untouched training result
[ -f training/models/bird_model_uncalibrated.pt ] || cp models/bird_model.pt training/models/bird_model_uncalibrated.pt

if [ ! -f "$OUT/metrics_finetuned.json" ]; then
  step "fine-tuned evaluate" evaluate --set all --calibrate --skip-done || { echo "=== ABORT"; exit 1; }
  cp "$OUT/metrics.json" "$OUT/metrics_finetuned.json"
fi
if [ ! -f "$OUT/metrics_probe_bioclip2.json" ]; then
  step "probe evaluate" evaluate --set all --model probe_imageomics__bioclip-2.pt --skip-done \
    || { echo "=== ABORT"; exit 1; }
  cp "$OUT/metrics.json" "$OUT/metrics_probe_bioclip2.json"
fi
echo "=== ALL DONE $(date -Is)  compare metrics_finetuned.json with metrics_probe_bioclip2.json"
