#!/usr/bin/env bash
# Step 4, optional checks (~1.5 h): WiSE-FT weight blends (a winning blend gets a full calibrated
# evaluation) and the pretraining leakage check. Resumable.
# Run in the background:  setsid nohup bash training/scripts/4_extras.sh >> training/outputs/extras_run.log 2>&1 &
source "$(dirname "$0")/common.sh"

step "wise sweep" wise || { echo "=== ABORT"; exit 1; }
if [ -f training/models/bird_model_wise.pt ] && [ ! -f "$OUT/metrics_wise.json" ]; then
  step "wise evaluate" evaluate --set all --calibrate --model bird_model_wise.pt --skip-done \
    || { echo "=== ABORT"; exit 1; }
  cp "$OUT/metrics.json" "$OUT/metrics_wise.json"
fi
step leakage leakage || { echo "=== ABORT"; exit 1; }
echo "=== ALL DONE $(date -Is)"
