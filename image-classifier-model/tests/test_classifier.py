import pytest

torch = pytest.importorskip("torch")

from birdclf.classifier import LinearHead  # noqa: E402
from birdclf.features import backbone_key, pool  # noqa: E402


def test_head_roundtrip_and_topk(tmp_path):
    head = LinearHead(
        weight=torch.eye(3, 4),
        bias=torch.zeros(3),
        mean=torch.zeros(4),
        std=torch.ones(4),
        classes=["a", "b", "c"],
    )
    path = tmp_path / "head.pt"
    head.save(path)
    loaded = LinearHead.load(path)
    top = loaded.topk(torch.tensor([[0.0, 5.0, 0.0, 0.0]]), k=2)[0]
    assert top[0][0] == "b" and top[0][1] > 0.9
    assert loaded.classes == ["a", "b", "c"]


def test_pool_concatenates_cls_and_mean():
    h = torch.arange(2 * 3 * 2, dtype=torch.float32).reshape(2, 3, 2)
    out = pool(h)
    assert out.shape == (2, 4)
    assert torch.equal(out[0], torch.tensor([0.0, 1.0, 3.0, 4.0]))


def test_legacy_head_without_backbone_field_loads_as_dinov2(tmp_path):
    path = tmp_path / "old.pt"
    torch.save(
        {
            "weight": torch.eye(2, 3),
            "bias": torch.zeros(2),
            "mean": torch.zeros(3),
            "std": torch.ones(3),
            "classes": ["a", "b"],
        },
        path,
    )
    assert LinearHead.load(path).backbone == "facebook/dinov2-base"


def test_head_roundtrip_keeps_backbone(tmp_path):
    head = LinearHead(torch.eye(2, 3), torch.zeros(2), torch.zeros(3), torch.ones(3), ["a", "b"])
    head.backbone = "imageomics/bioclip-2"
    head.save(tmp_path / "h.pt")
    assert LinearHead.load(tmp_path / "h.pt").backbone == "imageomics/bioclip-2"


def test_backbone_key_is_filesystem_safe():
    name = "timm/eva02_large_patch14_clip_336.merged2b_ft_inat21"
    assert backbone_key(name) == "timm__eva02_large_patch14_clip_336.merged2b_ft_inat21"
    key = backbone_key('we/ird:na"me\\x y')
    assert not set(key) & set('/\\:" ')
