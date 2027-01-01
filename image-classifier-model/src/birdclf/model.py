"""BirdModel: a fine-tunable vision backbone plus a linear species head.

The checkpoint stores weights together with everything needed to use them (class names,
backbone name, input size, normalization, calibration temperature), so prediction needs no
other file and `load` never downloads pretrained weights.
"""

from pathlib import Path

import torch
import torch.nn as nn

from birdclf import paths
from birdclf.features import build_backbone, square_transform


class BirdModel(nn.Module):
    def __init__(
        self,
        backbone: nn.Module,
        feat_dim: int,
        classes: list[str],
        backbone_name: str,
        img_size: int,
        mean: tuple[float, ...],
        std: tuple[float, ...],
        temperature: float = 1.0,
    ):
        super().__init__()
        self.backbone = backbone
        self.head = nn.Linear(feat_dim, len(classes))
        self.feat_dim = feat_dim
        self.classes = [str(c) for c in classes]
        self.backbone_name = backbone_name
        self.img_size = img_size
        self.mean = tuple(mean)
        self.std = tuple(std)
        self.temperature = temperature  # softmax(logits / temperature); fitted by `evaluate`

    @classmethod
    def create(cls, backbone_name: str, classes: list[str], pretrained: bool = True):
        spec = build_backbone(backbone_name, pretrained=pretrained)
        return cls(
            spec.module, spec.feat_dim, classes, backbone_name, spec.img_size, spec.mean, spec.std
        )

    def transform(self):
        """PIL square crop -> normalized tensor (the eval-time transform)."""
        return square_transform(self.img_size, self.mean, self.std)

    def set_grad_checkpointing(self, enable: bool = True) -> None:
        set_fn = getattr(self.backbone, "set_grad_checkpointing", None)
        if set_fn is not None:
            set_fn(enable)

    def device(self) -> torch.device:
        return self.head.weight.device

    def logits(self, pixels: torch.Tensor) -> torch.Tensor:
        return self.head(self.backbone(pixels.to(self.device())))

    forward = logits

    @torch.no_grad()
    def predict_proba(self, pixels: torch.Tensor) -> torch.Tensor:
        """(N, 3, H, W) normalized pixels -> (N, C) calibrated probabilities."""
        return self.predict_with_features(pixels)[0]

    @torch.no_grad()
    def predict_with_features(self, pixels: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        """The probabilities, and the (N, feat_dim) backbone features they were made from."""
        features = self.backbone(pixels.to(self.device()))
        logits = self.head(features).float()
        return torch.softmax(logits / self.temperature, dim=-1), features.float()

    def save(self, path: Path | None = None) -> None:
        path = Path(path or paths.BIRD_MODEL)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")  # write aside, then swap: a stop mid-save can't corrupt it
        torch.save(
            {
                "state_dict": {k: v.detach().cpu() for k, v in self.state_dict().items()},
                "feat_dim": self.feat_dim,
                "classes": self.classes,
                "backbone_name": self.backbone_name,
                "img_size": self.img_size,
                "mean": list(self.mean),
                "std": list(self.std),
                "temperature": self.temperature,
            },
            tmp,
        )
        tmp.replace(path)

    @classmethod
    def load(cls, path: Path | None = None, device: str = "cpu") -> "BirdModel":
        path = path or paths.BIRD_MODEL
        if not Path(path).exists():
            raise SystemExit(f"{path} not found -- run `birdclf train --mode finetune` first.")
        ck = torch.load(path, map_location="cpu", weights_only=True)
        spec = build_backbone(ck["backbone_name"], pretrained=False)
        model = cls(
            spec.module,
            ck["feat_dim"],
            ck["classes"],
            ck["backbone_name"],
            ck["img_size"],
            ck["mean"],
            ck["std"],
            ck.get("temperature", 1.0),
        )
        model.load_state_dict(ck["state_dict"])
        return model.to(device).eval()
