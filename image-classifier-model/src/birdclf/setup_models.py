"""One-time setup: download the backbones and detectors the config uses into models/."""

from birdclf import paths

DINOV2 = "facebook/dinov2-base"


def _is_cached(name: str) -> bool:
    """True if `name` already has weights (not just config files) in the Hugging Face cache."""
    snapshots = paths.HF_CACHE / ("models--" + name.replace("/", "--")) / "snapshots"
    weights = ("*.safetensors", "*.bin", "*.pt", "*.pth")
    return snapshots.is_dir() and any(f for pat in weights for f in snapshots.rglob(pat))


def fetch_backbone(name: str) -> None:
    if _is_cached(name):
        print("backbone already cached:", name)
        return
    from birdclf.features import build_backbone

    paths.HF_CACHE.mkdir(parents=True, exist_ok=True)
    build_backbone(name, pretrained=True)  # downloads into paths.HF_CACHE
    print("downloaded backbone:", name)


def fetch_dinov2_copy() -> None:
    """Local DINOv2-base copy used by the bake-off (and legacy probes)."""
    if (paths.DINOV2_DIR / "config.json").exists():
        print("DINOv2 already present:", paths.DINOV2_DIR)
        return
    from transformers import AutoImageProcessor, AutoModel

    AutoImageProcessor.from_pretrained(DINOV2).save_pretrained(paths.DINOV2_DIR)
    AutoModel.from_pretrained(DINOV2).save_pretrained(paths.DINOV2_DIR)
    print("saved DINOv2-base to", paths.DINOV2_DIR)


def fetch_detector(name: str | None = None) -> None:
    """Download detector weights (official Ultralytics release) into models/<name>."""
    weights = paths.MODELS / (name or paths.YOLO_WEIGHTS.name)
    if weights.exists():
        print("detector weights already present:", weights)
        return
    from ultralytics.utils.downloads import attempt_download_asset

    attempt_download_asset(str(weights))
    print("saved detector weights to", weights)


def run(cfg: dict) -> None:
    """Download every model the config uses. The only command allowed online (see [privacy])."""
    paths.MODELS.mkdir(parents=True, exist_ok=True)
    fetch_backbone(cfg["model"]["backbone"])
    for name in cfg["bakeoff"]["backbones"]:
        if name == DINOV2:
            fetch_dinov2_copy()
        elif name != cfg["model"]["backbone"]:
            fetch_backbone(name)
    fetch_detector()  # YOLOv8m: the photo filter's "contains a bird" score
    fetch_detector(cfg["detection"]["crop"].get("model"))  # the bird detector used for crops
