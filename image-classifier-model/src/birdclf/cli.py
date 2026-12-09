"""Command-line entry point: `birdclf <command>` or `python -m birdclf <command>`."""

import argparse
import math
import os
import sys
from pathlib import Path

from birdclf import config, paths

EVAL_SETS = ("val", "field_test", "field_hard", "cub")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="birdclf",
        description="Bird species classifier for personal photos.",
        epilog="classify: setup, predict, filter, batch, report, pipeline\n"
        "training (see training/README.md): fetch, prepare, check, build-testset, bakeoff, "
        "train, evaluate, wise, leakage, detcheck",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    sub = p.add_subparsers(dest="command", required=True, metavar="<command>")

    sub.add_parser("setup", help="download the models the config uses into models/")

    s = sub.add_parser("fetch", help="download iNaturalist training photos")
    s.add_argument(
        "--focus", action="store_true", help="only species in outputs/focus_species.json"
    )
    s.add_argument("--limit", type=int, help="only the first N species (quick test)")

    sub.add_parser("prepare", help="detect birds and save context crops for training")

    s = sub.add_parser("build-testset", help="build the field-like field_test / field_hard sets")
    s.add_argument("--limit", type=int, help="only the first N species (quick test)")

    s = sub.add_parser("check", help="validate the dataset and report small species")
    s.add_argument("--remove-small", action="store_true", help="delete species below the minimums")

    sub.add_parser("bakeoff", help="compare backbones with frozen-feature linear probes")

    s = sub.add_parser("train", help="fine-tune the model (or train a linear probe)")
    s.add_argument("--mode", choices=("probe", "finetune"), default="finetune")
    s.add_argument("--epochs", type=int)
    s.add_argument("--reembed", action="store_true", help="probe: discard cached embeddings first")
    s.add_argument(
        "--max-steps", type=int, help="finetune: stop after N optimizer steps (smoke test)"
    )

    s = sub.add_parser("evaluate", help="accuracy, calibration and weakest species per test set")
    s.add_argument("--set", choices=(*EVAL_SETS, "all"), default="all", dest="set_name")
    s.add_argument(
        "--calibrate",
        action="store_true",
        help="fit the temperature on val, save it into the model, recommend predict.low_conf",
    )
    s.add_argument(
        "--model", help="a model file in models/ or training/models/ instead of [predict] model"
    )
    s.add_argument(
        "--skip-done",
        action="store_true",
        help="skip sets metrics.json already holds for this model (resume an interrupted run)",
    )

    s = sub.add_parser("predict", help="classify photos in a folder (default: data/samples)")
    s.add_argument("folder", nargs="?")
    s.add_argument("-k", type=int, help="number of guesses to show")
    s.add_argument("--no-report", action="store_true", help="skip the HTML report in outputs/runs/")
    s.add_argument("--limit", type=int, help="only N photos, evenly spread through the folder")

    for name, text in [
        ("filter", "find photos with no bird (writes outputs/excluded.txt)"),
        ("batch", "classify a whole photo/video folder into outputs/predictions.csv"),
        ("pipeline", "filter -> batch -> report"),
    ]:
        s = sub.add_parser(name, help=text)
        s.add_argument("folder", nargs="?", help="default: photo_folder in configs/local.toml")

    sub.add_parser("report", help="build outputs/report.html from predictions.csv")

    sub.add_parser("leakage", help="field-test accuracy on photos BioCLIP 2 can't have seen")

    s = sub.add_parser("wise", help="WiSE-FT: blend fine-tuned and pretrained weights, pick α")
    s.add_argument("--alphas", help="comma-separated blend weights, e.g. 0.5,0.7,0.9")

    s = sub.add_parser("detcheck", help="labelled check set for the bird detector (your photos)")
    s.add_argument(
        "action",
        choices=["build", "score", "sweep", "extend", "nobird"],
        help="build sheets / score settings / sweep settings / add unlabelled boxes to label / "
        "train the not-a-bird check",
    )
    return p


def missing_data(set_name: str) -> str | None:
    """Why `set_name` cannot be evaluated (None if its data is present)."""
    if set_name == "val":
        return None if paths.CROPS_TSV.exists() else "no crops.tsv -- run `birdclf prepare`"
    if set_name == "field_test":
        has = paths.FIELD_TEST.is_dir() and any(paths.FIELD_TEST.rglob("*.jpg"))
        return None if has else "no field_test images -- run `birdclf build-testset`"
    if set_name == "field_hard":
        ok = paths.FIELD_HARD.exists()
        return None if ok else "no field_hard.txt -- run `birdclf build-testset`"
    return None if paths.CUB_ROOT.exists() else f"CUB not found at {paths.CUB_ROOT}"


def recommended_low_conf(threshold: float) -> float | None:
    """`threshold_at_97` rounded up to 3 decimals; None if no threshold reaches 97%."""
    return None if threshold > 1.0 else min(1.0, math.ceil(threshold * 1000) / 1000)


def run_evaluate(
    cfg: dict,
    set_name: str = "all",
    calibrate: bool = False,
    model: str | None = None,
    skip_done: bool = False,
) -> None:
    import json

    from birdclf.predict import Predictor
    from birdclf.training import evaluate

    if model:
        cfg["predict"]["model"] = model

    if set_name == "all":
        wanted = list(EVAL_SETS)
    else:
        wanted = [set_name]
    if calibrate and "val" not in wanted:
        wanted.insert(0, "val")  # the temperature is fitted on val

    todo = []
    for name in wanted:
        reason = missing_data(name)
        if reason is None:
            todo.append(name)
        elif set_name == "all":
            print(f"skipping {name}: {reason}")
        else:
            raise SystemExit(f"Cannot evaluate {name}: {reason}")
    if not todo:
        raise SystemExit("Nothing to evaluate.")

    predictor = Predictor(cfg)
    print("model:", predictor.model_name)
    if calibrate and predictor.model is None:
        raise SystemExit("--calibrate needs a fine-tuned model (run `birdclf train` first).")
    if skip_done and paths.METRICS_JSON.exists():
        saved = json.loads(paths.METRICS_JSON.read_text(encoding="utf-8"))
        if saved.get("model") == predictor.model_name:
            # with --calibrate, val always re-runs: it refits (and re-saves) the temperature
            sets = saved.get("sets", {})
            done = [n for n in todo if n in sets and not (calibrate and n == "val")]
            if done:
                print("already in metrics.json, skipped:", ", ".join(done))
            todo = [n for n in todo if n not in done]

    results = {}
    for name in todo:
        results[name] = evaluate.evaluate_set(cfg, name, predictor)
        if calibrate and name == "val":
            # val ran through the current temperature; scale it by what is still needed
            predictor.model.temperature *= results["val"]["temperature"]
            predictor.model.save(predictor.model_path)
            print(f"saved temperature {predictor.model.temperature:.3f} to {predictor.model_path}")

    if calibrate:
        field = results.get("field_test")
        low = recommended_low_conf(field["threshold_at_97"]) if field else None
        if low is not None:
            print("\nFor 97% accuracy on field_test, paste into configs/local.toml:")
            print(f"[predict]\nlow_conf = {low}")
        elif field:
            print("\nNo confidence threshold reaches 97% on field_test; keep predict.low_conf.")
        else:
            print("\nRun `birdclf evaluate --set field_test` to get a predict.low_conf value.")


def run_name(args) -> str:
    """Folder name for this run under outputs/runs/, after the timestamp."""
    from birdclf import runs

    cmd = args.command
    if cmd == "predict":
        from birdclf import imaging
        from birdclf.review.predict_report import run_name as predict_run_name

        folder = Path(args.folder) if args.folder else paths.SAMPLES
        n = len(imaging.find_files(folder, recursive=False)) if folder.is_dir() else 0
        n = min(n, args.limit) if args.limit else n
        return predict_run_name(n, folder)
    detail = getattr(args, "action", None) or getattr(args, "set_name", None)
    detail = detail or getattr(args, "mode", None)
    if getattr(args, "focus", False):
        detail = "focus"
    name = f"{cmd}-{detail}" if detail else cmd
    if getattr(args, "folder", None):
        name += "_" + runs.slug(Path(args.folder).name)
    return name


def main(argv=None) -> None:
    from birdclf import runs

    argv = sys.argv[1:] if argv is None else list(argv)
    args = build_parser().parse_args(argv)
    cfg = config.load()
    set_offline(args.command, cfg)
    try:
        with runs.record(run_name(args), argv, cfg):
            try:
                dispatch(args, cfg)
            except Exception as e:
                if is_offline_miss(e):
                    raise SystemExit(f"{OFFLINE_HINT}\n({type(e).__name__}: {e})") from e
                raise
    except KeyboardInterrupt:  # Ctrl-C, or SIGTERM (runs.Stopped): already recorded as stopped
        print("stopped.", file=sys.stderr)
        raise SystemExit(130) from None


OFFLINE_HINT = (
    "A model this command needs isn't downloaded, and downloads are off ([privacy] hf_offline). "
    "Run `birdclf setup` to download every model the config uses."
)


def set_offline(command: str, cfg: dict) -> None:
    """Keep Hugging Face offline for every command but `setup` (must run before HF imports)."""
    if command != "setup" and cfg.get("privacy", {}).get("hf_offline", True):
        os.environ.setdefault("HF_HUB_OFFLINE", "1")
        os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
        os.environ.setdefault("YOLO_OFFLINE", "1")  # no "am I online?" DNS probe at import


def is_offline_miss(e: BaseException) -> bool:
    """True if `e` (or what caused it) is Hugging Face refusing to download in offline mode."""
    misses = {"LocalEntryNotFoundError", "OfflineModeIsEnabled"}
    chain = [e, e.__cause__, e.__context__]
    return any(type(x).__name__ in misses for x in chain if x is not None)


def dispatch(args, cfg: dict) -> None:
    cmd = args.command

    # heavy dependencies (torch, ultralytics) are imported only by the command that needs them
    if cmd == "setup":
        from birdclf import setup_models

        setup_models.run(cfg)
    elif cmd == "fetch":
        from birdclf.training import fetch

        fetch.run(cfg, focus=args.focus, limit=args.limit)
    elif cmd == "prepare":
        from birdclf.training import prepare

        prepare.run(cfg)
    elif cmd == "build-testset":
        from birdclf.training import test_sets

        test_sets.build(cfg, limit=args.limit)
    elif cmd == "check":
        from birdclf.training import check

        check.run(cfg, remove_small=args.remove_small)
    elif cmd == "bakeoff":
        from birdclf.training import bakeoff

        bakeoff.run(cfg)
    elif cmd == "train" and args.mode == "finetune":
        from birdclf.training import finetune

        finetune.run(cfg, epochs=args.epochs, max_steps=args.max_steps)
    elif cmd == "train":
        from birdclf.training import train

        train.run(cfg, reembed=args.reembed, epochs=args.epochs, mode="probe")
    elif cmd == "evaluate":
        run_evaluate(cfg, args.set_name, args.calibrate, args.model, args.skip_done)
    elif cmd == "predict":
        from birdclf import predict

        predict.run(args.folder, cfg, k=args.k, report=not args.no_report, limit=args.limit)
    elif cmd == "report":
        from birdclf.review import report

        report.run(cfg)
    elif cmd == "leakage":
        from birdclf.training import leakage

        leakage.run(cfg)
    elif cmd == "wise":
        from birdclf.training import wise

        alphas = [float(a) for a in args.alphas.split(",")] if args.alphas else None
        wise.run(cfg, alphas)
    elif cmd == "detcheck":
        from birdclf.training import detcheck

        if args.action == "nobird":
            from birdclf.training import nobird_train

            nobird_train.train(cfg)
        else:
            getattr(detcheck, args.action)(cfg)
    else:  # filter, batch, pipeline
        folder = config.resolve_folder(args.folder, cfg)
        if cmd in ("filter", "pipeline"):
            from birdclf.review import bird_filter

            bird_filter.run(folder, cfg)
        if cmd in ("batch", "pipeline"):
            from birdclf import batch

            batch.run(folder, cfg)
        if cmd == "pipeline":
            from birdclf.review import report

            report.run(cfg)


if __name__ == "__main__":
    main()
