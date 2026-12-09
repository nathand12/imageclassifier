import csv

import pytest
from PIL import Image

from test_model import tiny_model, tiny_spec

torch = pytest.importorskip("torch")

from birdclf import config, paths  # noqa: E402
from birdclf import model as model_mod  # noqa: E402
from birdclf.classifier import LinearHead  # noqa: E402
from birdclf.model import BirdModel  # noqa: E402
from birdclf.training import finetune  # noqa: E402

FIELDS = ["split", "species", "photo", "file", "found", "x1", "y1", "x2", "y2", "conf"]


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    """Six synthetic crops (2 species x train/val) in a temporary crops.tsv."""
    crops = tmp_path / "crops"
    monkeypatch.setattr(paths, "CROPS", crops)
    monkeypatch.setattr(paths, "CROPS_TSV", crops / "crops.tsv")
    monkeypatch.setattr(paths, "BIRD_MODEL", tmp_path / "models" / "bird_model.pt")
    monkeypatch.setattr(paths, "CLASSIFIER", tmp_path / "models" / "classifier.pt")
    monkeypatch.setattr(paths, "OUTPUTS", tmp_path / "outputs")
    monkeypatch.setattr(model_mod, "build_backbone", tiny_spec)

    rows = []
    for split, species, n in [("train", "a_b", 2), ("train", "c_d", 2), ("val", "a_b", 1)]:
        for i in range(n):
            rel = f"{split}/{species}/{i}.jpg"
            (crops / split / species).mkdir(parents=True, exist_ok=True)
            color = (200, 30, 30) if species == "a_b" else (30, 30, 200)
            Image.new("RGB", (64, 48), color).save(crops / rel)
            rows.append([split, species, str(i), rel, 1, 10, 8, 50, 40, 0.9])
    (crops / "val" / "c_d").mkdir(parents=True)
    Image.new("RGB", (64, 48), (30, 30, 200)).save(crops / "val" / "c_d" / "0.jpg")
    rows.append(["val", "c_d", "0", "val/c_d/0.jpg", 0, 0, 0, 64, 48, 0])
    with paths.CROPS_TSV.open("w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(FIELDS)
        w.writerows(rows)

    cfg = config.load(local=tmp_path / "none.toml")
    cfg["model"]["backbone"] = "tiny"
    cfg["train"]["workers"] = 0
    cfg["finetune"].update(
        batch=2,
        accum=2,
        workers=0,
        grad_checkpointing=False,
        epochs=1,
        warmup_epochs=1,
        probe_init=False,
        ema_decay=0.9,
    )
    return cfg


def test_finetune_smoke_saves_loadable_model_and_resumes(workspace):
    finetune.run(workspace, max_steps=2)

    assert paths.BIRD_MODEL.exists() and finetune.last_path().exists()
    loaded = BirdModel.load(paths.BIRD_MODEL)
    assert loaded.classes == ["a_b", "c_d"]
    log = list(csv.DictReader(finetune.log_path().open()))
    assert len(log) == 1 and 0.0 <= float(log[0]["val_top1"]) <= 1.0

    workspace["finetune"]["epochs"] = 2  # resumes after epoch 1 instead of restarting
    finetune.run(workspace, max_steps=4)
    assert [r["epoch"] for r in csv.DictReader(finetune.log_path().open())] == ["1", "2"]


def test_warmup_cosine_shape():
    f = finetune.warmup_cosine(warmup_steps=4, total_steps=20)
    assert f(0) == pytest.approx(0.25) and f(3) == pytest.approx(1.0)
    assert f(4) == pytest.approx(1.0) and f(12) == pytest.approx(0.5)
    assert f(20) == pytest.approx(0.0, abs=1e-9)


def test_layer_decay_gives_deeper_blocks_higher_lr():
    model = tiny_model()
    groups = finetune.backbone_groups(model.backbone, lr=1e-3, weight_decay=0.05, decay=0.5)
    lr_of = {id(p): g["lr"] for g in groups for p in g["params"]}
    emb, block0, block1, out = (
        lr_of[id(model.backbone.patch_embed.weight)],
        lr_of[id(model.backbone.blocks[0].weight)],
        lr_of[id(model.backbone.blocks[1].weight)],
        lr_of[id(model.backbone.out.weight)],
    )
    assert emb < block0 < block1 < out == pytest.approx(1e-3)
    no_decay = [g for g in groups if g["weight_decay"] == 0.0]
    assert any(model.backbone.blocks[0].bias is p for g in no_decay for p in g["params"])


def test_freeze_first_blocks_freezes_embedding_and_early_blocks():
    model = tiny_model()
    finetune.freeze_first_blocks(model.backbone, 1)
    bb = model.backbone
    assert not bb.patch_embed.weight.requires_grad and not bb.blocks[0].weight.requires_grad
    assert bb.blocks[1].weight.requires_grad and bb.out.weight.requires_grad


def test_warm_start_folds_probe_standardization(workspace):
    model = tiny_model()
    model.classes = ["a_b", "c_d"]
    model.head = torch.nn.Linear(8, 2)
    torch.manual_seed(0)
    probe = LinearHead(
        weight=torch.randn(2, 8),
        bias=torch.randn(2),
        mean=torch.randn(8),
        std=torch.rand(8) + 0.5,
        classes=["a_b", "c_d"],
        backbone="tiny",
    )
    probe.save(paths.CLASSIFIER)

    assert finetune.warm_start_head(model)
    feats = torch.randn(5, 8)
    assert torch.allclose(model.head(feats), probe.logits(feats), atol=1e-5)

    model.backbone_name = "other"  # different backbone: probe must be ignored
    assert not finetune.warm_start_head(model)


class FakeBackbone:
    """Embeds a crop as its mean color (3 features): enough to tell red from blue birds."""

    name, key, img_size, device = "fake/color", "fake__color", 16, "cpu"

    def __init__(self, name="fake/color", device=None):
        self.transform = tiny_model().transform()

    def embed_pixels(self, pixels, amp=False):
        return pixels.mean((2, 3))


def test_embed_crops_is_cached_and_aligned_with_rows(workspace):
    from birdclf.training import train

    backbone = FakeBackbone()
    X, y = train.embed_crops(backbone, "train", workspace)
    assert X.shape == (4, 3) and sorted(set(y)) == ["a_b", "c_d"]
    assert (paths.EMBEDDINGS_ROOT / backbone.key / "train_X.npy").exists()

    backbone.embed_pixels = None  # a second call must come from the cache
    X2, _ = train.embed_crops(backbone, "train", workspace)
    assert (X2 == X).all()


def test_probe_and_bakeoff_run_end_to_end(workspace, monkeypatch, tmp_path):
    from birdclf.training import bakeoff, train

    monkeypatch.setattr(paths, "EMBEDDINGS_ROOT", tmp_path / "emb")
    monkeypatch.setattr(paths, "BAKEOFF_JSON", tmp_path / "bakeoff.json")
    monkeypatch.setattr(train, "Backbone", FakeBackbone)
    monkeypatch.setattr(bakeoff, "Backbone", FakeBackbone)
    workspace["train"]["epochs"] = 5

    train.run(workspace, epochs=5)
    assert not paths.CLASSIFIER.exists()  # v0.2's probe file is never overwritten
    head = LinearHead.load(train.probe_path("fake/color"))
    assert head.classes == ["a_b", "c_d"] and head.backbone == "fake/color"

    workspace["bakeoff"]["backbones"] = ["fake/color"]
    workspace["bakeoff"]["unseen_after_obs_id"] = 0  # synthetic stems are "0", "1", ...
    results = bakeoff.run(workspace)
    r = results["fake/color"]
    assert r["top1"] == pytest.approx(1.0) and r["embed_ms_per_image"] is not None
    assert r["val_post2021"]["num_val"] == r["num_val"] and r["val_post2021"]["top1"] == r["top1"]
    assert paths.BAKEOFF_JSON.exists()


def test_epoch_sampler_is_reproducible_and_resumes_mid_epoch():
    s = finetune.EpochSampler(10, seed=3)
    s.set_epoch(2)
    full = list(s)
    again = finetune.EpochSampler(10, seed=3)
    again.set_epoch(2)
    assert sorted(full) == list(range(10)) and full == list(again)  # same seed+epoch: same order
    s.set_epoch(2, start=4)
    assert list(s) == full[4:] and len(s) == 6
    s.set_epoch(3)
    assert list(s) != full  # each epoch has its own order


def test_ema_tracks_weights_and_swaps_without_copies():
    model = torch.nn.Linear(3, 2)
    ema = finetune.Ema(model, decay=0.5)
    start = model.weight.detach().clone()
    with torch.no_grad():
        model.weight.add_(1.0)
    ema.update(model)  # warm-up decay (1+1)/(10+1) ~ 0.18: the average moves most of the way
    assert torch.all(ema.shadow[0] > start) and torch.all(ema.shadow[0] < model.weight)
    avg, live = ema.shadow[0].clone(), model.weight.detach().clone()
    ema.swap(model)
    assert torch.equal(model.weight, avg) and torch.equal(ema.shadow[0], live)
    ema.swap(model)
    assert torch.equal(model.weight, live)

    other = finetune.Ema(model, decay=0.5)
    other.load_state_dict(ema.state_dict())
    assert other.updates == 1 and torch.equal(other.shadow[0], ema.shadow[0])


def test_stop_request_waits_for_the_step_then_quits_on_second_signal():
    stop = finetune.StopRequest()
    stop._ask(2, None)
    assert stop.requested
    with pytest.raises(KeyboardInterrupt):
        stop._ask(2, None)


def test_stop_mid_epoch_saves_and_resumes_at_the_same_photo(workspace, monkeypatch):
    from birdclf.runs import Stopped

    workspace["finetune"]["accum"] = 1  # 4 train photos, batch 2: two steps per epoch

    class StopAfterFirstStep(finetune.StopRequest):
        @property
        def requested(self):
            return True

        @requested.setter
        def requested(self, value):
            pass

    monkeypatch.setattr(finetune, "StopRequest", StopAfterFirstStep)
    with pytest.raises(Stopped):
        finetune.run(workspace)
    state = torch.load(finetune.last_path(), weights_only=False)
    assert (state["epoch"], state["micro"], state["step"]) == (0, 1, 1)
    assert state["ema"]["updates"] == 1 and not finetune.log_path().exists()

    monkeypatch.setattr(finetune, "StopRequest", StopRequestReal)
    finetune.run(workspace)
    log = list(csv.DictReader(finetune.log_path().open()))
    assert [(r["epoch"], r["step"]) for r in log] == [("1", "2")]  # one epoch, no step repeated
    assert log[0]["ema_top1"] != ""


StopRequestReal = finetune.StopRequest


def test_warm_start_prefers_the_backbones_own_probe(workspace):
    from birdclf.training import train

    model = tiny_model()
    model.classes = ["a_b", "c_d"]
    model.head = torch.nn.Linear(8, 2)
    probe = LinearHead(
        weight=torch.ones(2, 8),
        bias=torch.zeros(2),
        mean=torch.zeros(8),
        std=torch.ones(8),
        classes=["a_b", "c_d"],
        backbone="tiny",
    )
    probe.save(train.probe_path("tiny"))
    assert finetune.warm_start_head(model)
    assert torch.allclose(model.head.weight, torch.ones(2, 8))


def test_stopping_with_worker_processes_exits_cleanly(workspace, monkeypatch):
    """Workers ignore SIGTERM, so they must be shut down explicitly or the exit would hang."""
    import multiprocessing

    from birdclf.runs import Stopped

    workspace["finetune"].update(accum=1, workers=2)

    class StopAtOnce(finetune.StopRequest):
        requested = property(lambda self: True, lambda self, value: None)

    held = []  # keep the loaders alive, as the uncaught exception does at a real exit
    real_make_loaders = finetune.make_loaders
    monkeypatch.setattr(
        finetune, "make_loaders", lambda *a: held.append(real_make_loaders(*a)) or held[-1]
    )
    monkeypatch.setattr(finetune, "StopRequest", StopAtOnce)
    with pytest.raises(Stopped):
        finetune.run(workspace)
    assert held and multiprocessing.active_children() == []
