"""Linear classification head on standardized frozen backbone features, saved as a .pt file."""

from dataclasses import dataclass
from pathlib import Path

import torch

from birdclf import paths

LEGACY_BACKBONE = "facebook/dinov2-base"  # checkpoints saved before `backbone` was recorded


@dataclass
class LinearHead:
    weight: torch.Tensor  # (num_classes, feat_dim)
    bias: torch.Tensor  # (num_classes,)
    mean: torch.Tensor  # (feat_dim,) feature standardization
    std: torch.Tensor
    classes: list[str]
    backbone: str = LEGACY_BACKBONE  # which backbone produced the features

    @classmethod
    def load(cls, path: Path | None = None, device: str = "cpu") -> "LinearHead":
        path = path or paths.CLASSIFIER
        if not Path(path).exists():
            raise SystemExit(f"{path} not found -- run `birdclf train` first.")
        # weights_only=False: older checkpoints store class names as numpy strings
        ck = torch.load(path, map_location=device, weights_only=False)
        return cls(
            weight=ck["weight"].to(device),
            bias=ck["bias"].to(device),
            mean=torch.as_tensor(ck["mean"], dtype=torch.float32).to(device),
            std=torch.as_tensor(ck["std"], dtype=torch.float32).to(device),
            classes=[str(c) for c in ck["classes"]],
            backbone=str(ck.get("backbone", LEGACY_BACKBONE)),
        )

    def save(self, path: Path | None = None) -> None:
        path = path or paths.CLASSIFIER
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        torch.save(
            {
                "weight": self.weight.detach().cpu(),
                "bias": self.bias.detach().cpu(),
                "mean": self.mean.detach().cpu(),
                "std": self.std.detach().cpu(),
                "classes": [str(c) for c in self.classes],
                "backbone": self.backbone,
            },
            path,
        )

    def logits(self, feats: torch.Tensor) -> torch.Tensor:
        return ((feats - self.mean) / self.std) @ self.weight.T + self.bias

    def probs(self, feats: torch.Tensor) -> torch.Tensor:
        return torch.softmax(self.logits(feats), dim=-1)

    def topk(self, feats: torch.Tensor, k: int = 5) -> list[list[tuple[str, float]]]:
        """Top-k (label, probability) per input row."""
        top = self.probs(feats).topk(k, dim=-1)
        return [
            [(self.classes[i], p) for i, p in zip(idx, ps, strict=True)]
            for idx, ps in zip(top.indices.tolist(), top.values.tolist(), strict=True)
        ]
