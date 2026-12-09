"""Leakage check (`birdclf leakage`): were field-test photos seen during BioCLIP 2's pretraining?

BioCLIP 2 was pretrained on TreeOfLife-200M, built from the GBIF occurrence snapshot of
2024-05-01, which includes iNaturalist research-grade photos. A field-test photo whose
observation was created after the snapshot can't have been in it. iNaturalist numbers
observations in creation order, so the observation id in each file name (`<obs>_<photo>.jpg`)
splits the field test into:

    maybe seen      obs id <  SNAPSHOT_OBS   (created before 2024-05-01)
    unseen          obs id >= UNSEEN_OBS     (created 2024-06-01 or later: a month's margin)

If pretraining memory inflated the scores, the "maybe seen" photos would score clearly higher
than the unseen ones *of the same species*. The species-matched gap (mean over species with
photos in both groups, with a bootstrap interval) is the main number; raw group accuracies mix
in different species. Scores come from the `wise` crop cache, so the detector isn't re-run.
"""

import json

import numpy as np

from birdclf import paths
from birdclf.training import evaluate

SNAPSHOT_OBS = 212_217_582  # first iNat observation created 2024-05-01 (API, created_d1)
UNSEEN_OBS = 219_511_204  # first iNat observation created 2024-06-01
OUT_JSON = paths.TRAINING_OUTPUTS / "leakage.json"
MIN_PER_GROUP = 3  # photos per species in each group for the species-matched comparison


def obs_id(path) -> int | None:
    head = path.stem.split("_")[0]
    return int(head) if head.isdigit() else None


def matched_gap(correct, species, seen, unseen, min_n=MIN_PER_GROUP, boots=2000, seed=0):
    """Mean over species of (accuracy on maybe-seen − accuracy on unseen), with a 95% interval."""
    gaps = []
    for s in np.unique(species):
        a, b = correct[(species == s) & seen], correct[(species == s) & unseen]
        if len(a) >= min_n and len(b) >= min_n:
            gaps.append(a.mean() - b.mean())
    gaps = np.array(gaps)
    if not len(gaps):
        return {"species": 0}
    rng = np.random.default_rng(seed)
    means = [rng.choice(gaps, len(gaps)).mean() for _ in range(boots)]
    lo, hi = np.percentile(means, [2.5, 97.5])
    return {"species": len(gaps), "gap": float(gaps.mean()), "ci95": [float(lo), float(hi)]}


def run(cfg: dict) -> dict:
    from birdclf.predict import Predictor
    from birdclf.training import wise

    predictor = Predictor(cfg)  # the model in use, calibrated
    model = predictor.model
    if model is None:
        raise SystemExit("The leakage check needs the fine-tuned model (models/bird_model.pt).")
    files, y, hard = wise._items(model.classes)
    cache = wise.build_cache(cfg, predictor, files, cfg["wise"].get("workers", 6))
    keep = cache["n_crops"] > 0
    probs = wise.score(model, cache, cfg["wise"].get("batch", 64))[keep]
    files = [f for f, k in zip(files, keep, strict=True) if k]
    y, hard = y[keep], hard[keep]
    ids = np.array([obs_id(f) or 0 for f in files])
    seen, unseen = ids < SNAPSHOT_OBS, ids >= UNSEEN_OBS
    correct = (probs.argmax(1) == y).astype(float)

    result = {
        "model": predictor.model_name,
        "snapshot": "GBIF occurrence 2024-05-01 (TreeOfLife-200M, doi:10.15468/dl.bfv433)",
        "maybe_seen_below_obs": SNAPSHOT_OBS,
        "unseen_from_obs": UNSEEN_OBS,
        "sets": {},
    }
    print(f"model: {predictor.model_name}")
    for name, m in (("field_test", np.ones(len(y), bool)), ("field_hard", hard)):
        groups = {}
        for g, sel in (("maybe_seen", m & seen), ("unseen", m & unseen)):
            s = evaluate.summarize(probs[sel], y[sel], model.classes)
            groups[g] = {k: s[k] for k in ("num_images", "num_species", "top1", "acc@80")}
            groups[g]["coverage_at_97"] = s["coverage_at_97"]
        gap = matched_gap(correct[m], y[m], seen[m], unseen[m])
        result["sets"][name] = {**groups, "species_matched_gap": gap}
        ms, un = groups["maybe_seen"], groups["unseen"]
        print(
            f"\n{name}: maybe seen {ms['num_images']:,} photos, top-1 {ms['top1']:.3f} | "
            f"unseen {un['num_images']:,} photos, top-1 {un['top1']:.3f}"
        )
        if gap["species"]:
            lo, hi = gap["ci95"]
            print(
                f"  same-species gap (maybe seen - unseen) over {gap['species']} species: "
                f"{100 * gap['gap']:+.1f} pt (95% interval {100 * lo:+.1f} to {100 * hi:+.1f})"
            )
    OUT_JSON.write_text(json.dumps(result, indent=1), encoding="utf-8")
    print("\nsaved", OUT_JSON)
    return result
