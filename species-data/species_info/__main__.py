"""Build species_info.json for the classifier's species.

    python -m species_info                       # all species in species_list.txt
    python -m species_info --only Turdus_migratorius Cardinalis_cardinalis
    python -m species_info --limit 20 --out output/sample
    python -m species_info --add-photos --model-url http://localhost:8100
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from species_info.build import Builder, add_labelled_photos, write_outputs
from species_info.http import DEFAULT_USER_AGENT, Http
from species_info.photos import PhotoScorer

ROOT = Path(__file__).resolve().parent.parent
CLASSIFIER_COMMON_NAMES = ROOT.parent / "image-classifier-model" / "models" / "common_names.json"


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="species_info", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--species-list", type=Path, default=ROOT / "species_list.txt",
                    help="one classifier label per line, e.g. Turdus_migratorius")
    ap.add_argument("--overrides", type=Path, default=ROOT / "overrides.json")
    ap.add_argument("--common-names", type=Path, default=CLASSIFIER_COMMON_NAMES,
                    help="classifier common_names.json (fallback English names; optional)")
    ap.add_argument("--out", type=Path, default=ROOT / "output")
    ap.add_argument("--cache", type=Path, default=ROOT / ".cache")
    ap.add_argument("--only", nargs="+", metavar="LABEL", help="build just these labels")
    ap.add_argument("--limit", type=int, help="build only the first N labels")
    ap.add_argument("--refresh", action="store_true", help="ignore cached API responses")
    ap.add_argument("--model-url", metavar="URL",
                    help="bird model service (e.g. http://localhost:8100): rank photos by how "
                         "clearly the model sees the species; without it photos are unranked")
    ap.add_argument("--user-agent", default=DEFAULT_USER_AGENT,
                    help="HTTP User-Agent; Wikimedia asks for a way to contact you")
    ap.add_argument("--add-photos", action="store_true",
                    help="only add a female and a juvenile photo to the species in the existing "
                         "output file; needs --model-url")
    args = ap.parse_args(argv)
    if args.add_photos and not args.model_url:
        ap.error("--add-photos needs --model-url")

    labels = [
        line.strip()
        for line in args.species_list.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.startswith("#")
    ]
    if args.only:
        labels = [x for x in args.only]
    if args.limit:
        labels = labels[: args.limit]

    overrides = {}
    if args.overrides.exists():
        raw = json.loads(args.overrides.read_text(encoding="utf-8"))
        overrides = {k: v for k, v in raw.items() if not k.startswith("_")}
    common_names = {}
    if args.common_names.exists():
        common_names = json.loads(args.common_names.read_text(encoding="utf-8"))

    start = time.monotonic()
    http = Http(args.cache, user_agent=args.user_agent, refresh=args.refresh)
    scorer = PhotoScorer(args.model_url, args.cache, args.user_agent) if args.model_url else None
    if args.add_photos:
        stats = add_labelled_photos(args.out / "species_info.json", http, scorer, overrides)
        print(f"Added: {dict(stats)} ({http.network_calls} network calls)")
        return
    builder = Builder(http, overrides, common_names, scorer)
    webdata = builder.fetch_web(labels)
    records = [builder.record(label, webdata[label]) for label in labels]
    path = write_outputs(records, args.out)
    print(
        f"Wrote {len(records)} species to {path} "
        f"({http.network_calls} network calls, {time.monotonic() - start:.0f} s)"
    )


if __name__ == "__main__":
    main()
