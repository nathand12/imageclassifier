"""Is this box really a bird? A small check trained on your own labelled detector boxes.

The detector sometimes boxes leaves, posts, sticks, flower heads or butterflies. Those boxes get
a low species confidence and would land in "needs review". This check scores each box's
*bird probability*: a logistic head on the image features of a general image-text model
(DFN2B CLIP), trained on the boxes labelled bird / not a bird in `birdclf detcheck`.

    birdclf detcheck nobird     # train it (training/nobird_train.py), cross-validated

`Predictor` asks for the bird probability of every box below the review threshold and drops
the ones `is_not_bird` rejects. A photo left without a bird is tagged "No bird".
"""

import torch
from PIL import Image

from birdclf import paths

HEAD = paths.NOBIRD_HEAD
SCALE = 20.0  # features are unit length; scaling them lets a weak L2 penalty work
NOT_BIRD_BELOW = 0.15  # bird_prob under this (for a box below low_conf) => "not a bird"


def is_not_bird(species_conf: float, bird_prob: float, low_conf: float) -> bool:
    """Should this detected box be treated as "not a bird"?

    species_conf  the classifier's top-1 probability for the box (calibrated)
    bird_prob     this module's probability that the box shows a bird at all
    low_conf      the review threshold: boxes below it would go to "needs review"
    """
    # Only boxes headed for review are judged; a confident species guess is never overruled.
    # 0.15 sits where stricter stops paying: ~90% of non-birds removed, ~2.5% of birds lost
    # (tiny flying silhouettes, birds buried in branches), measured on the detcheck labels.
    return species_conf < low_conf and bird_prob < NOT_BIRD_BELOW


class NotBirdCheck:
    """The trained head on top of `verify.BirdVerifier` image features."""

    def __init__(self, path=HEAD):
        from birdclf import verify

        state = torch.load(path, map_location="cpu", weights_only=True)
        self.w, self.b, self.scale = state["w"], state["b"], float(state["scale"])
        self.verifier = verify.get_verifier(state["verifier"])

    def bird_prob(self, img: Image.Image, boxes) -> list[float]:
        if not boxes:
            return []
        feats = self.verifier.embed(img, [tuple(b) for b in boxes])
        return torch.sigmoid(feats @ self.w * self.scale + self.b).tolist()


_check: NotBirdCheck | None = None


def get_check() -> NotBirdCheck | None:
    """The trained check, or None if `birdclf detcheck nobird` hasn't been run."""
    global _check
    if _check is None and HEAD.exists():
        _check = NotBirdCheck()
    return _check
