import pytest

from birdclf import config, paths


def test_default_config_has_all_sections():
    cfg = config.load(local=paths.CONFIGS / "does-not-exist.toml")
    for section in (
        "predict",
        "video",
        "detection",
        "filter",
        "model",
        "train",
        "finetune",
        "augment",
        "fetch",
        "prepare",
        "testset",
        "check",
    ):
        assert section in cfg
    assert cfg["detection"]["crop"]["out_size"] == 336


def test_local_overrides_are_deep_merged(tmp_path):
    local = tmp_path / "local.toml"
    local.write_text('photo_folder = "x"\n[train]\nepochs = 5\n')
    cfg = config.load(local=local)
    assert cfg["photo_folder"] == "x"
    assert cfg["train"]["epochs"] == 5
    assert cfg["train"]["batch"] == 64  # untouched default survives


def test_resolve_folder_prefers_argument(tmp_path):
    assert config.resolve_folder(str(tmp_path), {"photo_folder": "/nope"}) == tmp_path


def test_resolve_folder_errors_clearly():
    with pytest.raises(SystemExit, match="No photo folder"):
        config.resolve_folder(None, {})
    with pytest.raises(SystemExit, match="not found"):
        config.resolve_folder("/definitely/not/here", {})
