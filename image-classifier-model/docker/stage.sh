#!/usr/bin/env bash
# Stage what the image needs into docker/ as plain files (no symlinks, so it also builds from
# Windows). Run where models/ is; re-run after retraining.
#
#   docker/models/   only what classification loads (~3 GB): bird_model.pt, yolo11x.pt,
#                    yolov8m.pt, nobird_head.pt, common_names.json, and in hf-cache BioCLIP 2's
#                    architecture file (its weights are inside bird_model.pt) and the DFN2B model
#                    behind the not-a-bird check
set -euo pipefail
cd "$(dirname "$0")/.."            # image-classifier-model/

OUT=docker/models
# install (not cp): sets plain permissions, so re-running can always overwrite the copies
install -m 0644 -D -t "$OUT" models/bird_model.pt models/yolo11x.pt models/yolov8m.pt \
  models/nobird_head.pt models/common_names.json

copy_repo() {  # copy_repo <cache folder> <file>...: those snapshot files, dereferenced
  local src="models/hf-cache/$1" dst="$OUT/hf-cache/$1" rev; shift
  rev=$(cat "$src/refs/main")
  install -m 0644 -D "$src/refs/main" "$dst/refs/main"
  if [ -d "$src/.no_exist" ]; then   # "this file doesn't exist" markers
    (cd "$src" && find .no_exist -type f) | while read -r m; do install -m 0644 -D "$src/$m" "$dst/$m"; done
  fi
  for f in "$@"; do install -m 0644 -D "$src/snapshots/$rev/$f" "$dst/snapshots/$rev/$f"; done
}
copy_repo models--imageomics--bioclip-2 open_clip_config.json
copy_repo models--apple--DFN2B-CLIP-ViT-L-14 open_clip_pytorch_model.bin

du -sh "$OUT"
