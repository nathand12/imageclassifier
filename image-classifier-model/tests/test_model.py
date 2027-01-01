import pytest

torch = pytest.importorskip("torch")
nn = torch.nn

from birdclf import model as model_mod  # noqa: E402
from birdclf.features import BackboneSpec  # noqa: E402
from birdclf.model import BirdModel  # noqa: E402

CLASSES = ["a_b", "c_d", "e_f"]


class TinyBackbone(nn.Module):
    """Stand-in for a ViT: conv embedding, two blocks, norm -> 8 features."""

    def __init__(self):
        super().__init__()
        self.patch_embed = nn.Conv2d(3, 4, 4, stride=4)
        self.blocks = nn.ModuleList([nn.Linear(4, 4), nn.Linear(4, 4)])
        self.norm = nn.LayerNorm(4)
        self.out = nn.Linear(4, 8)

    def forward(self, x):
        x = self.patch_embed(x).mean((2, 3))
        for block in self.blocks:
            x = torch.relu(block(x))
        return self.out(self.norm(x))


def tiny_spec(name="tiny", pretrained=True) -> BackboneSpec:
    return BackboneSpec(TinyBackbone(), 16, (0.5, 0.5, 0.5), (0.25, 0.25, 0.25), 8)


def tiny_model() -> BirdModel:
    spec = tiny_spec()
    return BirdModel(
        spec.module, spec.feat_dim, CLASSES, "tiny", spec.img_size, spec.mean, spec.std
    )


@pytest.fixture(autouse=True)
def inject_tiny(monkeypatch):
    monkeypatch.setattr(model_mod, "build_backbone", tiny_spec)


def test_predict_proba_applies_temperature():
    model = tiny_model().eval()
    px = torch.randn(2, 3, 16, 16)
    logits = model.logits(px)
    assert torch.allclose(model.predict_proba(px), torch.softmax(logits, -1), atol=1e-6)
    model.temperature = 2.0
    assert torch.allclose(model.predict_proba(px), torch.softmax(logits / 2, -1), atol=1e-6)
    probs, features = model.predict_with_features(px)
    assert torch.allclose(probs, model.predict_proba(px), atol=1e-6)
    assert torch.allclose(model.head(features), logits, atol=1e-5)


def test_save_load_roundtrip(tmp_path):
    model = tiny_model().eval()
    model.temperature = 1.7
    px = torch.randn(3, 3, 16, 16)
    path = tmp_path / "m.pt"
    model.save(path)

    loaded = BirdModel.load(path, "cpu")
    assert loaded.classes == CLASSES and loaded.backbone_name == "tiny"
    assert loaded.img_size == 16 and loaded.temperature == pytest.approx(1.7)
    assert loaded.mean == (0.5, 0.5, 0.5) and not loaded.training
    assert torch.allclose(loaded.predict_proba(px), model.predict_proba(px), atol=1e-6)


def test_transform_gives_normalized_square_tensor():
    from PIL import Image

    out = tiny_model().transform()(Image.new("RGB", (40, 20), (127, 127, 127)))
    assert out.shape == (3, 16, 16)
    assert out.abs().max() < 0.1  # gray 127/255 ~ 0.5 -> ~0 after (x - .5) / .25
