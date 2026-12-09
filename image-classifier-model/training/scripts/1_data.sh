#!/usr/bin/env bash
# Step 1, data (~10 h): download + crop the training photos, build the field-like test set,
# score the current model (the baseline to beat), then compare backbones.
# Resumable: re-run to continue; finished species and steps are skipped.
# Run in the background:  setsid nohup bash training/scripts/1_data.sh >> training/outputs/data_run.log 2>&1 &
source "$(dirname "$0")/common.sh"

ok=0
for attempt in 1 2 3 4 5; do  # fetch skips finished species, so a retry continues where it died
  if step "fetch (attempt $attempt)" fetch; then ok=1; break; fi
  sleep 300
done
[ "$ok" = 1 ] || { echo "=== ABORT: fetch failed 5 times"; exit 1; }

step build-testset build-testset || { echo "=== ABORT"; exit 1; }
if [ ! -f "$OUT/metrics_baseline.json" ]; then
  step "baseline evaluate" evaluate --set all || { echo "=== ABORT"; exit 1; }
  cp "$OUT/metrics.json" "$OUT/metrics_baseline.json"
fi
step bakeoff bakeoff || { echo "=== ABORT"; exit 1; }
echo "=== ALL DONE $(date -Is)  next: set [model] backbone to the bake-off winner, then 2_train.sh"
