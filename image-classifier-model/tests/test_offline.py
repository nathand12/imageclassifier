import pytest

from birdclf import cli


class LocalEntryNotFoundError(Exception):  # same name as huggingface_hub's offline miss
    pass


@pytest.fixture
def clean_env(monkeypatch):
    for var in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE", "YOLO_OFFLINE"):
        monkeypatch.setenv(var, "")  # records the real value, so it is restored afterwards
        monkeypatch.delenv(var)
    return monkeypatch


def test_offline_for_everything_but_setup(clean_env):
    cli.set_offline("setup", {})
    assert "HF_HUB_OFFLINE" not in cli.os.environ
    cli.set_offline("predict", {})
    assert cli.os.environ["HF_HUB_OFFLINE"] == "1" and cli.os.environ["YOLO_OFFLINE"] == "1"


def test_offline_can_be_turned_off(clean_env):
    cli.set_offline("bakeoff", {"privacy": {"hf_offline": False}})
    assert "HF_HUB_OFFLINE" not in cli.os.environ


def test_an_explicit_env_setting_wins(clean_env):
    clean_env.setenv("HF_HUB_OFFLINE", "0")
    cli.set_offline("predict", {})
    assert cli.os.environ["HF_HUB_OFFLINE"] == "0"


def test_offline_miss_detected_through_wrapping():
    try:
        try:
            raise LocalEntryNotFoundError("not cached")
        except LocalEntryNotFoundError as inner:
            raise OSError("couldn't load the model") from inner
    except OSError as e:
        assert cli.is_offline_miss(e)
    assert not cli.is_offline_miss(ValueError("x"))


def test_missing_model_gives_setup_hint(clean_env):
    def boom(args, cfg):
        raise LocalEntryNotFoundError("timm/some-model")

    clean_env.setattr(cli, "dispatch", boom)
    with pytest.raises(SystemExit, match="birdclf setup"):
        cli.main(["evaluate"])


def test_a_stop_exits_with_130_without_a_traceback(clean_env, capsys):
    from birdclf.runs import Stopped

    def stop(args, cfg):
        raise Stopped("stop requested")

    clean_env.setattr(cli, "dispatch", stop)
    with pytest.raises(SystemExit) as e:
        cli.main(["evaluate"])
    assert e.value.code == 130 and "stopped." in capsys.readouterr().err
