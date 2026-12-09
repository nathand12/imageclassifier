"""Build the field-like test sets: iNaturalist photos that look like your own camera shots.

Clean iNat portraits are too easy, so test images are chosen to match *your* photos' quality
statistics (bird size, sharpness, backlighting, cut-off birds, detector confidence) without
any manual labeling -- labels come from iNat research-grade consensus.

1. Score your own photos with `quality.image_features` (the "reference").
2. Fit a small logistic regression that tells reference photos from iNat candidates. Its odds
   p / (1 - p) estimate the density ratio p_yours(x) / p_inat(x), used as sampling weights.
3. Per species: fetch test-bucket candidates, drop clean portraits, sample `test_keep_per_species`
   by those weights, and keep only the winners in `paths.FIELD_TEST`.
4. `field_hard` = the hardest third (small, blurry, low-confidence, backlit, cut off).
5. `outputs/test_set_match.html` shows how well the feature distributions match.

Also here: CUB-200-2011 as a secondary check (class names mapped to iNat species).
"""

import base64
import csv
import hashlib
import io
import json
import math
import random
import shutil
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

from birdclf import paths
from birdclf.imaging import IMG_EXT, find_files
from birdclf.training import quality

FEATURES = quality.FEATURES
WEIGHT_RANGE = (0.05, 20.0)
CALIBRATION_SPECIES = 40
CUB_API = "https://api.inaturalist.org/v1/taxa/autocomplete"
AVES_TAXON_ID = 3

# --------------------------------------------------------------------------- TSV helpers


def read_tsv(path) -> list[dict]:
    """Rows of a tab-separated file; feature columns become floats. [] if the file is missing."""
    path = Path(path)
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    for row in rows:
        for key in (*FEATURES, "hardness"):
            if key in row:
                row[key] = float(row[key])
    return rows


def write_tsv(path, fields: list[str], rows: list[dict], append: bool = False) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    new = not (append and path.exists())
    with open(path, "a" if append else "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, delimiter="\t", extrasaction="ignore")
        if new:
            w.writeheader()
        for row in rows:
            w.writerow({k: (f"{v:.6g}" if isinstance(v, float) else v) for k, v in row.items()})


def candidate_scores_path() -> Path:
    return paths.INAT_DATA / "test_candidate_scores.tsv"


def processed_species_path() -> Path:
    """Species already handled, including those where nothing was kept."""
    return paths.TEST_SCORES.with_name("processed_species.txt")


def domain_model_path() -> Path:
    return paths.USER_FEATURES.with_name("domain_model.json")


USER_FIELDS = ["path", *FEATURES]
CANDIDATE_FIELDS = ["rel", "species", *FEATURES]
SCORE_FIELDS = [*CANDIDATE_FIELDS, "hardness"]

# --------------------------------------------------------------------------- reference photos


def reference_photos(cfg: dict) -> list[Path]:
    """Your photos: only the folders listed in `[testset] reference_folders`.

    Nothing else (photo_folder, data/samples, outputs/review) is read, so you control exactly
    which photos define what "field-like" means.
    """
    folders = [Path(p).expanduser() for p in cfg["testset"].get("reference_folders", [])]
    seen, files = set(), []
    for folder in folders:
        if not folder.is_dir():
            continue
        for p in find_files(folder, IMG_EXT):
            if p not in seen:
                seen.add(p)
                files.append(p)
    return files


def reference_rows(cfg: dict) -> list[dict]:
    """Features of a seeded sample of your photos that contain a bird (cached, resumable)."""
    t = cfg["testset"]
    files = reference_photos(cfg)
    if len(files) > t["max_reference_photos"]:
        files = sorted(random.Random(t["seed"]).sample(files, t["max_reference_photos"]))
    cached = {r["path"]: r for r in read_tsv(paths.USER_FEATURES)}
    todo = [p for p in files if str(p) not in cached]
    print(f"{len(files)} reference photos ({len(todo)} to score)")
    for i, p in enumerate(todo, 1):
        feats = quality.score_image(p, cfg)
        if feats is None:
            continue
        row = {"path": str(p), **feats}
        write_tsv(paths.USER_FEATURES, USER_FIELDS, [row], append=True)
        cached[str(p)] = row
        if i % 50 == 0:
            print(f"  scored {i}/{len(todo)}")
    rows = [cached[str(p)] for p in files if str(p) in cached]
    found = [r for r in rows if r["n_birds"] > 0]
    if rows:
        print(f"no bird detected in {1 - len(found) / len(rows):.1%} of your photos (skipped)")
    return found


# --------------------------------------------------------------------------- density ratio


def transform(rows: list[dict]) -> np.ndarray:
    """(N, 7) feature matrix with heavy-tailed features on a log scale."""
    X = np.array([[r[k] for k in FEATURES] for r in rows], dtype=np.float64).reshape(
        -1, len(FEATURES)
    )
    X[:, FEATURES.index("box_frac")] = np.log(X[:, FEATURES.index("box_frac")] + 1e-3)
    X[:, FEATURES.index("sharpness")] = np.log1p(X[:, FEATURES.index("sharpness")])
    X[:, FEATURES.index("n_birds")] = np.log1p(X[:, FEATURES.index("n_birds")])
    return X


def _sigmoid(z: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(z, -30, 30)))


def fit_logistic(
    A: np.ndarray, t: np.ndarray, sample_w: np.ndarray, l2: float = 1.0, iters: int = 50
) -> np.ndarray:
    """Weighted, L2-regularised logistic regression (Newton steps); (D + 1,) with bias last."""
    A = np.c_[A, np.ones(len(A))]
    reg = np.full(A.shape[1], l2)
    reg[-1] = 0.0  # the bias is not penalised
    beta = np.zeros(A.shape[1])
    for _ in range(iters):
        p = _sigmoid(A @ beta)
        grad = A.T @ (sample_w * (p - t)) + reg * beta
        hess = A.T @ (A * (sample_w * p * (1 - p))[:, None]) + np.diag(reg)
        step = np.linalg.solve(hess, grad)
        beta -= step
        if np.abs(step).max() < 1e-8:
            break
    return beta


@dataclass
class DomainModel:
    """Logistic 'is this photo from the reference set?' model; its odds are sampling weights."""

    mean: list[float]
    std: list[float]
    coef: list[float]  # 2 * len(FEATURES) weights (features, squares) then the bias
    median_sharpness: float  # of the iNat candidates; used to define "clean" shots

    def _design(self, rows: list[dict]) -> np.ndarray:
        Z = (transform(rows) - np.array(self.mean)) / np.array(self.std)
        return np.c_[Z, Z**2]

    def weights(self, rows: list[dict]) -> np.ndarray:
        """Density-ratio weights p / (1 - p), clipped to [0.05, 20]."""
        if not rows:
            return np.zeros(0)
        coef = np.array(self.coef)
        logit = self._design(rows) @ coef[:-1] + coef[-1]
        return np.clip(np.exp(np.clip(logit, -30, 30)), *WEIGHT_RANGE)

    @classmethod
    def fit(cls, reference: list[dict], candidates: list[dict]) -> "DomainModel":
        reference = [r for r in reference if r["n_birds"] > 0]
        candidates = [r for r in candidates if r["n_birds"] > 0]
        if not reference or not candidates:
            raise SystemExit("Need photos with detected birds in both sets to fit the weights.")
        X = np.vstack([transform(reference), transform(candidates)])
        mean, std = X.mean(0), np.maximum(X.std(0), 1e-6)
        Z = (X - mean) / std
        t = np.r_[np.ones(len(reference)), np.zeros(len(candidates))]
        sample_w = np.where(t == 1, 0.5 / len(reference), 0.5 / len(candidates)) * len(
            t
        )  # balanced
        coef = fit_logistic(np.c_[Z, Z**2], t, sample_w)
        median = float(np.median([r["sharpness"] for r in candidates]))
        return cls(mean.tolist(), std.tolist(), coef.tolist(), median)

    def save(self, path: Path | None = None) -> None:
        path = Path(path or domain_model_path())
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(self.__dict__, indent=1), encoding="utf-8")

    @classmethod
    def load(cls, path: Path | None = None) -> "DomainModel":
        return cls(**json.loads(Path(path or domain_model_path()).read_text(encoding="utf-8")))


# --------------------------------------------------------------------------- selection


def rank_norm(x) -> np.ndarray:
    """Ranks scaled to [0, 1] (ties share their average rank)."""
    x = np.asarray(x, dtype=np.float64)
    n = len(x)
    if n < 2:
        return np.zeros(n)
    _, inv, counts = np.unique(x, return_inverse=True, return_counts=True)
    avg = np.cumsum(counts) - counts + (counts - 1) / 2
    return avg[inv] / (n - 1)


def hardness(rows: list[dict]) -> np.ndarray:
    """Mean of rank-normalised badness: small box, low sharpness, low confidence, off exposure,
    cut-off bird. Higher = harder."""
    col = {k: np.array([r[k] for r in rows], dtype=np.float64) for k in FEATURES}
    exposure_badness = np.abs(col["exposure"]) + np.maximum(
        -col["exposure"], 0
    )  # backlit counts double
    parts = [
        1 - rank_norm(col["box_frac"]),
        1 - rank_norm(col["sharpness"]),
        1 - rank_norm(col["det_conf"]),
        rank_norm(exposure_badness),
        rank_norm(col["edge_touch"]),
    ]
    return np.mean(parts, axis=0)


def weighted_sample(weights: np.ndarray, k: int, rng: np.random.Generator) -> np.ndarray:
    """Indices of k items drawn without replacement, probability ~ weight (Efraimidis-Spirakis)."""
    weights = np.asarray(weights, dtype=np.float64)
    if k >= len(weights):
        return np.arange(len(weights))
    keys = np.log(rng.random(len(weights))) / weights
    return np.sort(np.argsort(-keys)[:k])


def is_clean(row: dict, clean_box_frac: float, median_sharpness: float) -> bool:
    """A big, sharp portrait -- exactly what the field test should not contain."""
    return row["box_frac"] > clean_box_frac and row["sharpness"] > median_sharpness


def species_rng(seed: int, species: str) -> np.random.Generator:
    return np.random.default_rng(int(hashlib.md5(f"{seed}:{species}".encode()).hexdigest()[:8], 16))


def select_candidates(rows: list[dict], model: DomainModel, cfg: dict, species: str) -> list[dict]:
    """The rows to keep for one species: no clean shots, no undetected birds, weighted draw."""
    t = cfg["testset"]
    eligible = [
        r
        for r in rows
        if r["n_birds"] > 0 and not is_clean(r, t["clean_box_frac"], model.median_sharpness)
    ]
    if not eligible:
        return []
    picks = weighted_sample(
        model.weights(eligible),
        cfg["fetch"]["test_keep_per_species"],
        species_rng(t["seed"], species),
    )
    return [eligible[i] for i in picks]


# --------------------------------------------------------------------------- build


def score_candidates(files: list[Path], folder: str, cfg: dict, cache: dict) -> list[dict]:
    """Feature rows for downloaded candidates; new scores are appended to the candidate TSV."""
    rows, fresh = [], []
    for p in files:
        rel = f"{folder}/{p.name}"
        row = cache.get(rel)
        if row is None:
            feats = quality.score_image(p, cfg)
            if feats is None:
                continue
            row = {"rel": rel, "species": folder, **feats}
            cache[rel] = row
            fresh.append(row)
        rows.append(row)
    write_tsv(candidate_scores_path(), CANDIDATE_FIELDS, fresh, append=True)
    return rows


def _folder(name: str) -> str:
    return name.replace(" ", "_")


def _fetch_and_score(inat, taxon_id: int, name: str, cfg: dict, cache: dict) -> list[dict]:
    from birdclf.training import fetch

    files = fetch.fetch_test_candidates(inat, taxon_id, name, cfg)
    return score_candidates(list(files), _folder(name), cfg, cache)


def calibrate(inat, species: list, reference: list[dict], cfg: dict, cache: dict) -> DomainModel:
    """Fit the density-ratio model on a seeded random subset of species."""
    rng = random.Random(cfg["testset"]["seed"])
    chosen = rng.sample(species, min(CALIBRATION_SPECIES, len(species)))
    print(f"calibration: scoring candidates of {len(chosen)} species")
    rows = []
    for i, (taxon_id, name) in enumerate(chosen, 1):
        rows += _fetch_and_score(inat, taxon_id, name, cfg, cache)
        print(f"  [{i}/{len(chosen)}] {name}")
    model = DomainModel.fit(reference, rows)
    model.save()
    print("saved", domain_model_path())
    return model


def keep_species(rows: list[dict], folder: str) -> list[dict]:
    """Move the selected files into FIELD_TEST/<species>, delete the other candidates, and
    return the kept rows."""
    dest = paths.FIELD_TEST / folder
    dest.mkdir(parents=True, exist_ok=True)
    for row in rows:
        shutil.move(str(paths.TEST_CANDIDATES / row["rel"]), str(dest / Path(row["rel"]).name))
    shutil.rmtree(paths.TEST_CANDIDATES / folder, ignore_errors=True)
    return [{**r, "hardness": 0.0} for r in rows]


def finalize(cfg: dict) -> None:
    """Hardness over all kept images -> test_scores.tsv, field_hard.txt, match report."""
    rows = read_tsv(paths.TEST_SCORES)
    if not rows:
        print("no field_test images were kept")
        return
    h = hardness(rows)
    for r, v in zip(rows, h, strict=True):
        r["hardness"] = float(v)
    write_tsv(paths.TEST_SCORES, SCORE_FIELDS, rows)
    n_hard = max(1, math.ceil(cfg["testset"]["hard_fraction"] * len(rows)))
    hardest = sorted(rows, key=lambda r: -r["hardness"])[:n_hard]
    paths.FIELD_HARD.write_text(
        "\n".join(sorted(r["rel"] for r in hardest)) + "\n", encoding="utf-8"
    )
    print(f"field_test {len(rows)} images, field_hard {n_hard}")

    kept = {r["rel"] for r in rows}
    unselected = [r for r in read_tsv(candidate_scores_path()) if r["rel"] not in kept]
    user = [r for r in read_tsv(paths.USER_FEATURES) if r["n_birds"] > 0]
    write_match_report(
        user,
        rows,
        unselected,
        [paths.FIELD_TEST / r["rel"] for r in rows],
        seed=cfg["testset"]["seed"],
    )
    print("saved", paths.TEST_SET_MATCH_HTML)


def build(cfg: dict, limit: int | None = None) -> None:
    """Build field_test / field_hard from iNat test-bucket candidates (resumable)."""
    from birdclf.training import fetch

    reference = reference_rows(cfg)
    if not reference:
        raise SystemExit(
            "No reference photos with a detected bird. Set [testset] reference_folders in "
            "configs/local.toml to a folder of your camera photos."
        )
    inat = fetch.make_client(cfg)
    species, _ = fetch.species_list(inat, cfg["fetch"]["min_obs"])
    if limit:
        species = species[:limit]

    cache = {r["rel"]: r for r in read_tsv(candidate_scores_path())}
    if domain_model_path().exists():
        model = DomainModel.load()
    else:
        model = calibrate(inat, species, reference, cfg, cache)

    done = {r["species"] for r in read_tsv(paths.TEST_SCORES)}
    if processed_species_path().exists():
        done |= set(processed_species_path().read_text(encoding="utf-8").split())
    for i, (taxon_id, name) in enumerate(species, 1):
        folder = _folder(name)
        if folder in done:
            continue
        shutil.rmtree(paths.FIELD_TEST / folder, ignore_errors=True)  # interrupted earlier run
        rows = _fetch_and_score(inat, taxon_id, name, cfg, cache)
        kept = keep_species(select_candidates(rows, model, cfg, folder), folder)
        write_tsv(paths.TEST_SCORES, SCORE_FIELDS, kept, append=True)
        with open(processed_species_path(), "a", encoding="utf-8") as f:
            f.write(folder + "\n")
        print(f"[{i}/{len(species)}] {name}: {len(kept)} of {len(rows)} kept")
    finalize(cfg)


# --------------------------------------------------------------------------- match report

_SERIES = (("your photos", "#2a7de1"), ("field_test", "#e8710a"), ("iNat candidates", "#8a8f98"))
_DISCRETE = {"edge_touch": np.array([-0.5, 0.5, 1.5]), "n_birds": np.arange(0.5, 6.5)}
_LABELS = {"box_frac": "box_frac (log)", "sharpness": "sharpness (log)"}


def kl_divergence(p_counts, q_counts, alpha: float = 0.5) -> float:
    """KL(p || q) of two histograms (same bins) with add-alpha smoothing. 0 = identical."""
    p = np.asarray(p_counts, dtype=np.float64) + alpha
    q = np.asarray(q_counts, dtype=np.float64) + alpha
    p, q = p / p.sum(), q / q.sum()
    return float(np.sum(p * np.log(p / q)))


def _values(rows: list[dict], feature: str) -> np.ndarray:
    col = np.array([r[feature] for r in rows], dtype=np.float64)
    if feature == "box_frac":
        return np.log(col + 1e-3)
    if feature == "sharpness":
        return np.log1p(col)
    return col


def feature_edges(feature: str, groups: list[np.ndarray], bins: int) -> np.ndarray:
    """Shared bin edges for one feature: fixed for discrete features, else the 1-99% range."""
    if feature in _DISCRETE:
        return _DISCRETE[feature]
    pooled = np.concatenate([g for g in groups if len(g)])
    lo, hi = np.percentile(pooled, [1, 99])
    if hi <= lo:
        hi = lo + 1.0
    return np.linspace(lo, hi, bins + 1)


def _hist(values: np.ndarray, edges: np.ndarray) -> np.ndarray:
    return np.histogram(np.clip(values, edges[0], edges[-1]), bins=edges)[0]


def _svg(name: str, hists: list[np.ndarray], edges: np.ndarray, kl: list[float]) -> str:
    w, h, pad = 230, 92, 6
    dens = [x / x.sum() if x.sum() else x.astype(float) for x in hists]
    top = max(d.max() for d in dens) or 1.0
    n = len(edges) - 1
    parts = []
    for d, (_, color) in zip(dens, _SERIES, strict=True):
        pts = [(pad, h - 16)]
        for i, v in enumerate(d):
            y = h - 16 - (h - 26) * v / top
            pts += [(pad + (w - 2 * pad) * i / n, y), (pad + (w - 2 * pad) * (i + 1) / n, y)]
        pts.append((w - pad, h - 16))
        poly = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
        parts.append(
            f'<polygon points="{poly}" fill="{color}" fill-opacity=".16" stroke="{color}" '
            'stroke-width="1.5" stroke-linejoin="round"/>'
        )
    lo, hi = edges[0], edges[-1]
    if name == "box_frac":
        lo, hi = math.exp(lo) - 1e-3, math.exp(hi) - 1e-3
    elif name == "sharpness":
        lo, hi = math.expm1(lo), math.expm1(hi)
    axis = (
        f'<text x="{pad}" y="{h - 3}" class="ax">{lo:.3g}</text>'
        f'<text x="{w - pad}" y="{h - 3}" class="ax" text-anchor="end">{hi:.3g}</text>'
    )
    return (
        f"<figure><figcaption>{_LABELS.get(name, name)}"
        f"<span>KL field {kl[0]:.3f} &middot; cand {kl[1]:.3f}</span></figcaption>"
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{name} histograms">'
        f"{''.join(parts)}{axis}</svg>"
        "</figure>"
    )


def _thumb_strip(files: list[Path], n: int, seed: int) -> str:
    pick = random.Random(seed).sample(files, min(n, len(files)))
    imgs = []
    for p in pick:
        try:
            im = Image.open(p).convert("RGB")
            im.thumbnail((140, 140))
            buf = io.BytesIO()
            im.save(buf, "JPEG", quality=70)
        except Exception:
            continue
        b64 = base64.b64encode(buf.getvalue()).decode()
        imgs.append(
            f'<img alt="{p.parent.name}" title="{p.parent.name}" '
            f'src="data:image/jpeg;base64,{b64}">'
        )
    return "".join(imgs)


_CSS = """
:root{--bg:#fff;--fg:#1d2330;--mut:#667085;--line:#e4e7ec;--good:#17803d;--bad:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#14171f;--fg:#e6e9f0;--mut:#98a2b3;--line:#2a2f3a;
--good:#4ade80;--bad:#f87171}}
body{margin:0;padding:1.2rem 1rem;background:var(--bg);color:var(--fg);
font:14px/1.45 system-ui,sans-serif}
main{max-width:1000px;margin:auto}h1{font-size:1.25rem;margin:0 0 .3rem}
p{color:var(--mut);margin:.2rem 0 1rem}.legend span{margin-right:1rem}
.legend i{display:inline-block;width:.8rem;height:.8rem;border-radius:2px;margin-right:.3rem}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:.9rem}
figure{margin:0}figcaption{font-weight:600;font-size:.85rem;display:flex;
justify-content:space-between;gap:.5rem}figcaption span{font-weight:400;color:var(--mut)}
svg{width:100%;height:auto;border-bottom:1px solid var(--line)}.ax{font-size:9px;fill:var(--mut)}
table{border-collapse:collapse;margin:.5rem 0 1.2rem}td,th{padding:.2rem .8rem;
border-bottom:1px solid var(--line);text-align:right}th:first-child,td:first-child{text-align:left}
.good{color:var(--good)}.bad{color:var(--bad)}.strip{display:flex;flex-wrap:wrap;gap:4px}
.strip img{height:96px;border-radius:3px}
"""


def _mean(d: dict[str, float]) -> float:
    return sum(d.values()) / len(d)


def write_match_report(
    user: list[dict],
    field: list[dict],
    candidates: list[dict],
    field_files: list[Path],
    out: Path | None = None,
    bins: int = 20,
    seed: int = 0,
) -> dict[str, dict[str, float]]:
    """Self-contained HTML comparing feature histograms of your photos, field_test and the
    unselected iNat candidates. Returns {"field": {feature: KL}, "candidates": {...}} where KL is
    KL(yours || other): lower = closer to your photos."""
    out = Path(out or paths.TEST_SET_MATCH_HTML)
    kl = {"field": {}, "candidates": {}}
    figures = []
    for feature in FEATURES:
        groups = [_values(g, feature) if g else np.zeros(0) for g in (user, field, candidates)]
        edges = feature_edges(feature, groups, bins)
        hists = [_hist(g, edges) for g in groups]
        kl["field"][feature] = kl_divergence(hists[0], hists[1])
        kl["candidates"][feature] = kl_divergence(hists[0], hists[2])
        figures.append(
            _svg(feature, hists, edges, [kl["field"][feature], kl["candidates"][feature]])
        )

    legend = "".join(f'<span><i style="background:{c}"></i>{n}</span>' for n, c in _SERIES)
    table = "".join(
        f'<tr><td>{f}</td><td class="{"good" if kl["field"][f] <= kl["candidates"][f] else "bad"}">'
        f"{kl['field'][f]:.3f}</td><td>{kl['candidates'][f]:.3f}</td></tr>"
        for f in FEATURES
    )
    html = f"""<!doctype html><meta charset="utf-8"><title>Test set match</title>
<style>{_CSS}</style><main>
<h1>Does field_test look like my photos?</h1>
<p>{len(user)} of your photos &middot; {len(field)} field_test images &middot;
{len(candidates)} unselected iNat candidates (all with a detected bird).
Mean KL to your photos: field_test {_mean(kl["field"]):.3f},
candidates {_mean(kl["candidates"]):.3f}.</p>
<div class="legend">{legend}</div><br>
<div class="grid">{"".join(figures)}</div>
<h2 style="font-size:1rem">KL divergence from your photos (lower = closer)</h2>
<table><tr><th>feature</th><th>field_test</th><th>iNat candidates</th></tr>{table}</table>
<h2 style="font-size:1rem">24 random field_test images</h2>
<div class="strip">{_thumb_strip(field_files, 24, seed)}</div></main>"""
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    return kl


# --------------------------------------------------------------------------- CUB-200-2011

# CUB class -> iNat common-name query ("Black_footed_Albatross" -> "Black-footed Albatross" is done
# automatically). These are the names the automatic query gets wrong: CUB drops apostrophes,
# uses short or outdated names, or names a whole genus. None = skip the class.
CUB_OVERRIDES: dict[str, str | None] = {
    "Cardinal": "Northern Cardinal",
    "Frigatebird": "Magnificent Frigatebird",
    "Mockingbird": "Northern Mockingbird",
    "Nighthawk": "Common Nighthawk",
    "Geococcyx": "Greater Roadrunner",
    "Sayornis": None,  # genus-level class; the species is ambiguous
    "Green_Violetear": None,  # split into Mexican/Lesser Violetear; CUB photos may be either
    "Herring_Gull": "American Herring Gull",  # split; North American taxon
    "Yellow_Warbler": "Northern Yellow Warbler",  # split; iNat name for Setophaga aestiva
    "Florida_Jay": "Florida Scrub-Jay",
    "White_Pelican": "American White Pelican",
    "Myrtle_Warbler": "Yellow-rumped Warbler",
    "Tree_Sparrow": "American Tree Sparrow",
    "Artic_Tern": "Arctic Tern",
    "Chuck_will_Widow": "Chuck-will's-widow",
    "Whip_poor_Will": "Eastern Whip-poor-will",
    "Black_and_white_Warbler": "Black-and-white Warbler",
    "Gray_crowned_Rosy_Finch": "Gray-crowned Rosy-Finch",
    "Western_Wood_Pewee": "Western Wood-Pewee",
    "Nelson_Sharp_tailed_Sparrow": "Nelson's Sparrow",
    "Brewer_Blackbird": "Brewer's Blackbird",
    "Brewer_Sparrow": "Brewer's Sparrow",
    "Brandt_Cormorant": "Brandt's Cormorant",
    "Baird_Sparrow": "Baird's Sparrow",
    "Clark_Nutcracker": "Clark's Nutcracker",
    "Harris_Sparrow": "Harris's Sparrow",
    "Henslow_Sparrow": "Henslow's Sparrow",
    "Le_Conte_Sparrow": "LeConte's Sparrow",
    "Lincoln_Sparrow": "Lincoln's Sparrow",
    "Scott_Oriole": "Scott's Oriole",
    "Swainson_Warbler": "Swainson's Warbler",
    "Wilson_Warbler": "Wilson's Warbler",
    "Bewick_Wren": "Bewick's Wren",
    "Forsters_Tern": "Forster's Tern",
    "Anna_Hummingbird": "Anna's Hummingbird",
    "Heermann_Gull": "Heermann's Gull",
}
# A word ending like this is hyphenated onto the previous one ("Black footed" -> "Black-footed").
_HYPHEN_WORDS = {
    "footed", "billed", "winged", "breasted", "throated", "headed", "crowned", "tailed", "bellied",
    "sided", "capped", "eyed", "colored", "cockaded", "faced", "legged", "necked", "rumped",
    "toed", "backed", "eating",
}  # fmt: skip


def parse_cub_class(cub_class: str) -> tuple[int, str]:
    """'001.Black_footed_Albatross' -> (1, 'Black_footed_Albatross')."""
    num, _, name = cub_class.partition(".")
    return int(num), name


def query_variants(cub_class: str) -> list[str]:
    """Common-name queries to try for a CUB class, best first."""
    _, name = parse_cub_class(cub_class)
    if name in CUB_OVERRIDES:
        override = CUB_OVERRIDES[name]
        return [override] if override else []
    words = name.split("_")
    plain = " ".join(words)
    hyphenated: list[str] = []
    for word in words:
        if hyphenated and word.lower() in _HYPHEN_WORDS:
            hyphenated[-1] += "-" + word
        else:
            hyphenated.append(word)
    joined = " ".join(hyphenated)
    return [joined] if joined == plain else [joined, plain]


def _norm(s: str) -> str:
    return "".join(c for c in s.lower() if c.isalnum())


def pick_taxon(results: list[dict], query: str) -> str | None:
    """'Genus_species' of the bird species whose common name equals `query`, else None."""
    want = _norm(query)
    for res in results:
        if res.get("rank") != "species" or res.get("iconic_taxon_name", "Aves") != "Aves":
            continue
        if want in {
            _norm(res.get("preferred_common_name") or ""),
            _norm(res.get("matched_term") or ""),
        }:
            return res["name"].replace(" ", "_")
    return None


def _autocomplete(session, query: str) -> list[dict]:
    r = session.get(
        CUB_API,
        params={"q": query, "taxon_id": AVES_TAXON_ID, "rank": "species", "per_page": 10},
        timeout=60,
    )
    r.raise_for_status()
    time.sleep(1)  # about 1 request per second
    return r.json()["results"]


def cub_classes(root: Path | None = None) -> list[str]:
    """CUB class names in order, e.g. '001.Black_footed_Albatross'."""
    root = Path(root or paths.CUB_ROOT)
    lines = (root / "classes.txt").read_text(encoding="utf-8").splitlines()
    return [line.split(maxsplit=1)[1] for line in lines if line.strip()]


def cub_mapping(
    classes: list[str] | None = None, root: Path | None = None
) -> dict[str, str | None]:
    """CUB class -> iNat 'Genus_species' (None if unmappable). Cached in paths.CUB_MAP; only
    classes missing from the cache are looked up (network)."""
    classes = classes or cub_classes(root)
    cache: dict[str, str | None] = {}
    if paths.CUB_MAP.exists():
        cache = json.loads(paths.CUB_MAP.read_text(encoding="utf-8"))
    # Also retry classes cached as unmappable that have since gained an override.
    todo = [
        c
        for c in classes
        if c not in cache or (cache[c] is None and CUB_OVERRIDES.get(parse_cub_class(c)[1]))
    ]
    if todo:
        import requests

        session = requests.Session()
        session.headers.update({"User-Agent": "personal-bird-classifier"})
        for cls in todo:
            label = None
            try:
                for query in query_variants(cls):
                    label = pick_taxon(_autocomplete(session, query), query)
                    if label:
                        break
            except Exception as e:  # network problem: don't cache, retry next run
                print("lookup failed", cls, e)
                continue
            cache[cls] = label
            paths.CUB_MAP.parent.mkdir(parents=True, exist_ok=True)
            paths.CUB_MAP.write_text(
                json.dumps(cache, indent=1, ensure_ascii=False), encoding="utf-8"
            )
    return {c: cache.get(c) for c in classes}


def read_cub_index(
    root: Path | None = None,
) -> list[tuple[Path, str, tuple[float, float, float, float]]]:
    """(image path, CUB class, GT box xyxy) for every CUB image."""
    root = Path(root or paths.CUB_ROOT)

    def table(name: str) -> dict[int, list[str]]:
        lines = (root / name).read_text(encoding="utf-8").splitlines()
        return {int(p[0]): p[1:] for p in (ln.split() for ln in lines if ln.strip())}

    classes = cub_classes(root)
    images, labels, boxes = (
        table("images.txt"),
        table("image_class_labels.txt"),
        table("bounding_boxes.txt"),
    )
    out = []
    for img_id, (rel,) in images.items():
        x, y, w, h = (float(v) for v in boxes[img_id])
        out.append(
            (root / "images" / rel, classes[int(labels[img_id][0]) - 1], (x, y, x + w, y + h))
        )
    return out


def load_cub(
    classes: list[str], root: Path | None = None, mapping: dict[str, str | None] | None = None
) -> list[tuple[Path, str, tuple[float, float, float, float]]]:
    """CUB images whose species the model knows: [(path, 'Genus_species', gt_box_xyxy)]."""
    index = read_cub_index(root)
    mapping = mapping if mapping is not None else cub_mapping(root=root)
    known = set(classes)
    unmapped = sorted({c for c in mapping if mapping[c] is None})
    if unmapped:
        print(f"warning: {len(unmapped)} CUB classes have no iNat species and are dropped:")
        print("  " + ", ".join(parse_cub_class(c)[1] for c in unmapped))
    outside = sorted({m for m in mapping.values() if m and m not in known})
    if outside:
        print(f"note: {len(outside)} mapped CUB species are not in the model's classes")
    return [(p, mapping[c], box) for p, c, box in index if mapping.get(c) in known]
