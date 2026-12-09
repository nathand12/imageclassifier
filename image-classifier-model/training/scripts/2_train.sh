#!/usr/bin/env bash
# Step 2, fine-tune (~7.5 h on an RTX 5080): BioCLIP 2, 12 epochs, LP-FT + EMA.
# Saves every 15 min and on Ctrl-C / `pkill -f '[b]irdclf train'`; re-run to resume at the same photo.
# Run in the background:  setsid nohup bash training/scripts/2_train.sh >> training/outputs/finetune_run.log 2>&1 &
source "$(dirname "$0")/common.sh"
step finetune train --mode finetune || { echo "=== ABORT"; exit 1; }
echo "=== ALL DONE $(date -Is)  next: 3_evaluate.sh"
