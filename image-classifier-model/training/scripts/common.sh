# Shared by the training scripts: run from anywhere, log every step, stop at the first failure.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."   # image-classifier-model/
export PYTHONUNBUFFERED=1
OUT=training/outputs
mkdir -p "$OUT"

step() {  # step <name> <birdclf args...>
  local name=$1; shift
  echo "=== $name start $(date -Is)"
  .venv/bin/birdclf "$@" 2>&1 | grep --line-buffered -v -E "NMS time limit|initialized randomly"
  local rc=${PIPESTATUS[0]}
  echo "=== $name exit $rc $(date -Is)"
  return "$rc"
}
