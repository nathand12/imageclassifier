"""Image backbones: load DINOv2, timm or BioCLIP vision towers and turn crops into features.

`build_backbone` returns the trainable feature module (used by `model.BirdModel` for
fine-tuning); `Backbone` wraps the same loaders as a frozen embedder for linear probes.
"""

import re
from dataclasses import dataclass

import torch
import torch.nn as nn

from birdclf import paths

IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)
DINOV2_SIZE = 224


def get_device() -> str:
    return "cuda" if torch.cuda.is_available() else "cpu"


def pool(hidden: torch.Tensor) -> torch.Tensor:
    """(N, tokens, D) last hidden state -> (N, 2D) feature: [CLS, mean(patch tokens)]."""
    return torch.cat([hidden[:, 0], hidden[:, 1:].mean(1)], dim=1)


def backbone_key(name: str) -> str:
    """Filesystem-safe version of a backbone name (used for cache folders)."""
    return re.sub(r"[^A-Za-z0-9._-]", "_", name.replace("/", "__"))


def square_transform(img_size: int, mean, std):
    """Square crop -> normalized tensor. Plain resize, no center crop, so no margin is lost."""
    from torchvision import transforms as T

    return T.Compose(
        [
            T.Resize((img_size, img_size), interpolation=T.InterpolationMode.BICUBIC),
            T.ToTensor(),
            T.Normalize(tuple(mean), tuple(std)),
        ]
    )


def amp_dtype() -> torch.dtype:
    """bfloat16 where the GPU supports it, else float16."""
    if torch.cuda.is_available() and torch.cuda.is_bf16_supported():
        return torch.bfloat16
    return torch.float16


@dataclass
class BackboneSpec:
    module: nn.Module  # (N, 3, H, W) pixels -> (N, feat_dim) features
    img_size: int
    mean: tuple[float, ...]
    std: tuple[float, ...]
    feat_dim: int


class DinoFeatures(nn.Module):
    """Hugging Face DINOv2 returning the pooled [CLS, mean patch] feature."""

    def __init__(self, hf_model: nn.Module):
        super().__init__()
        self.hf = hf_model

    def forward(self, pixels: torch.Tensor) -> torch.Tensor:
        return pool(self.hf(pixel_values=pixels).last_hidden_state)

    def set_grad_checkpointing(self, enable: bool = True) -> None:
        if enable:
            self.hf.gradient_checkpointing_enable()
        else:
            self.hf.gradient_checkpointing_disable()


def _load_dinov2(name: str, pretrained: bool) -> BackboneSpec:
    from transformers import AutoConfig, AutoModel

    local = paths.DINOV2_DIR
    source = str(local) if name == "facebook/dinov2-base" and local.exists() else name
    if pretrained:
        hf = AutoModel.from_pretrained(source, cache_dir=paths.HF_CACHE)
    else:
        hf = AutoModel.from_config(AutoConfig.from_pretrained(source, cache_dir=paths.HF_CACHE))
    return BackboneSpec(
        DinoFeatures(hf), DINOV2_SIZE, IMAGENET_MEAN, IMAGENET_STD, 2 * hf.config.hidden_size
    )


def _load_timm(name: str, pretrained: bool) -> BackboneSpec:
    import timm

    model_id = name.removeprefix("timm/")
    if not timm.list_pretrained(model_id):  # not a registered "arch.tag": ask the hub
        model_id = f"hf-hub:{name}"
    module = timm.create_model(
        model_id, pretrained=pretrained, num_classes=0, cache_dir=str(paths.HF_CACHE)
    )
    cfg = timm.data.resolve_data_config({}, model=module)
    return BackboneSpec(
        module, cfg["input_size"][-1], tuple(cfg["mean"]), tuple(cfg["std"]), module.num_features
    )


def _load_open_clip(name: str, pretrained: bool) -> BackboneSpec:
    import open_clip

    model = open_clip.create_model(
        f"hf-hub:{name}", load_weights=pretrained, cache_dir=str(paths.HF_CACHE)
    )
    pre = open_clip.get_model_preprocess_cfg(model)
    size = pre["size"]
    size = size[0] if isinstance(size, (tuple, list)) else size
    visual = model.visual  # the image tower only; the text tower is not needed
    return BackboneSpec(visual, int(size), tuple(pre["mean"]), tuple(pre["std"]), visual.output_dim)


def build_backbone(name: str, pretrained: bool = True) -> BackboneSpec:
    """Create the vision tower named `name`. With `pretrained=False` nothing is downloaded
    except small config files (used when loading a fine-tuned checkpoint)."""
    if name.startswith("facebook/dinov2"):
        return _load_dinov2(name, pretrained)
    if name.startswith("timm/"):
        return _load_timm(name, pretrained)
    if name == "imageomics/bioclip-2":
        return _load_open_clip(name, pretrained)
    raise ValueError(
        f"Unsupported backbone {name!r}; use facebook/dinov2-*, timm/<model> or "
        "imageomics/bioclip-2."
    )


class Backbone:
    """Frozen feature extractor for linear probes (eval mode, no gradients)."""

    def __init__(self, name: str = "facebook/dinov2-base", device: str | None = None):
        spec = build_backbone(name, pretrained=True)
        self.name = name
        self.key = backbone_key(name)
        self.img_size = spec.img_size
        self.feat_dim = spec.feat_dim
        self.device = device or get_device()
        self.model = spec.module.to(self.device).eval()
        self.transform = square_transform(spec.img_size, spec.mean, spec.std)

    def preprocess(self, images) -> torch.Tensor:
        return torch.stack([self.transform(im.convert("RGB")) for im in images])

    @torch.no_grad()
    def embed_pixels(self, pixel_values: torch.Tensor, amp: bool = False) -> torch.Tensor:
        device_type = torch.device(self.device).type
        use_amp = amp and device_type == "cuda"
        with torch.autocast(device_type=device_type, dtype=amp_dtype(), enabled=use_amp):
            return self.model(pixel_values.to(self.device)).float()

    def embed(self, images) -> torch.Tensor:
        """PIL image or list of images -> (N, feat_dim) features on self.device."""
        if not isinstance(images, list):
            images = [images]
        return self.embed_pixels(self.preprocess(images))
