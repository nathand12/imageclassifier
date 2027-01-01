"""Is it really a bird? A zero-shot check of detector boxes with an image-text model.

The COCO "bird" detector sometimes boxes branches, twigs, buds, stumps or posts in the water. An
image-text (CLIP-style) model can tell those apart without any training. Each box is compared with
text prompts for birds and for the things that get mistaken for birds. The share of probability
on the bird prompts is the box's *birdness*, from 0 to 1.

The crop is the box itself plus a small margin, letterboxed onto grey, so a real bird just outside
a stick's box can't make the stick look like a bird.

Everything runs locally; the weights are downloaded once into models/hf-cache.
"""

import torch
from PIL import Image

from birdclf import gpu, paths

# key -> (open_clip architecture, pretrained tag)
MODELS = {
    "dfn2b": ("ViT-L-14", "dfn2b"),
    "siglip2": ("ViT-SO400M-16-SigLIP2-384", "webli"),
}
DEFAULT = "dfn2b"

BIRD_PROMPTS = [
    "a photo of a bird.",
    "a blurry photo of a bird.",
    "a photo of a small bird far away.",
    "a photo of a bird in flight.",
    "a close-up photo of a bird.",
    "a photo of a bird partly hidden by branches.",
    "a photo of a duck swimming on the water.",
    "a photo of part of a bird.",
]
NOT_BIRD_PROMPTS = [
    "a photo of a tree branch.",
    "a blurry photo of a branch.",
    "a photo of twigs.",
    "a photo of a stick in the water.",
    "a photo of a leaf.",
    "a photo of leaves.",
    "a photo of a bud on a branch.",
    "a photo of tree bark.",
    "a photo of a tree stump.",
    "a photo of a log.",
    "a photo of a wooden post.",
    "a photo of a rock.",
    "a photo of water.",
    "a photo of grass.",
    "a photo of a flower.",
    "a photo of a pine cone.",
    "a photo of a feather.",
    "a photo of the sky.",
    "a photo of an airplane.",
    "a photo of an insect.",
]

_verifiers: dict = {}


def letterbox(img: Image.Image, box, margin: float = 0.1, fill=(124, 124, 124)) -> Image.Image:
    """The box plus `margin` on each side, centred on a grey square."""
    x1, y1, x2, y2 = box
    mx, my = (x2 - x1) * margin, (y2 - y1) * margin
    region = (
        max(0, round(x1 - mx)),
        max(0, round(y1 - my)),
        min(img.width, round(x2 + mx)),
        min(img.height, round(y2 + my)),
    )
    crop = img.crop(region)
    side = max(crop.size + (1,))
    canvas = Image.new("RGB", (side, side), fill)
    canvas.paste(crop, ((side - crop.width) // 2, (side - crop.height) // 2))
    return canvas


class BirdVerifier:
    def __init__(self, which: str = DEFAULT, device: str | None = None):
        import open_clip

        arch, tag = MODELS[which]
        self.which = which
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        model, _, self.preprocess = open_clip.create_model_and_transforms(
            arch, pretrained=tag, cache_dir=str(paths.HF_CACHE)
        )
        self.model = model.eval().to(self.device)
        tokens = open_clip.get_tokenizer(arch)(BIRD_PROMPTS + NOT_BIRD_PROMPTS).to(self.device)
        with torch.no_grad():
            text = self.model.encode_text(tokens).float()
        self.text = text / text.norm(dim=-1, keepdim=True)
        self.scale = self.model.logit_scale.exp().item()

    @torch.no_grad()
    def embed(self, img: Image.Image, boxes, batch: int = 64) -> torch.Tensor:
        """(N, D) unit-length image features of the letterboxed boxes (for a trained check)."""
        img = img.convert("RGB")
        out = []
        for i in range(0, len(boxes), batch):
            x = torch.stack([self.preprocess(letterbox(img, b)) for b in boxes[i : i + batch]])

            def run(start: int, end: int, x=x) -> torch.Tensor:
                with torch.autocast(self.device, enabled=self.device == "cuda"):
                    f = self.model.encode_image(x[start:end].to(self.device)).float()
                return (f / f.norm(dim=-1, keepdim=True)).cpu()

            out += gpu.in_parts(run, len(x), batch)
        return torch.cat(out) if out else torch.zeros(0, self.text.shape[1])

    @torch.no_grad()
    def scores(self, img: Image.Image, boxes, batch: int = 64) -> list[float]:
        """Birdness (0..1) of each box in `img`."""
        out: list[float] = []
        img = img.convert("RGB")
        for i in range(0, len(boxes), batch):
            x = torch.stack([self.preprocess(letterbox(img, b)) for b in boxes[i : i + batch]])
            with gpu.LOCK:
                with torch.autocast(self.device, enabled=self.device == "cuda"):
                    f = self.model.encode_image(x.to(self.device)).float()
                f = f / f.norm(dim=-1, keepdim=True)
                p = (self.scale * f @ self.text.T).softmax(-1)
                out += p[:, : len(BIRD_PROMPTS)].sum(-1).tolist()
        return out


def get_verifier(which: str | None = None) -> BirdVerifier:
    which = which or DEFAULT
    if which not in _verifiers:
        _verifiers[which] = BirdVerifier(which)
    return _verifiers[which]
