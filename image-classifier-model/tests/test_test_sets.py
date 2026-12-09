import json
import math

import numpy as np
import pytest
from PIL import Image

from birdclf import paths
from birdclf.training import quality
from birdclf.training import test_sets as ts

CFG = {
    "testset": {
        "reference_folders": [],
        "max_reference_photos": 100,
        "clean_box_frac": 0.35,
        "hard_fraction": 0.34,
        "seed": 0,
    },
    "fetch": {"min_obs": 1, "test_keep_per_species": 5},
    "detection": {"crop": {}},
}


def make_row(rng, kind: str, rel: str = "x/y.jpg") -> dict:
    """kind 'ref' = small, soft, low-confidence; 'clean' = big sharp portrait; 'inat' = mixed."""
    if kind == "ref":
        row = dict(box_frac=rng.uniform(0.01, 0.1), det_conf=rng.uniform(0.2, 0.6),
                   sharpness=rng.uniform(5, 60), exposure=rng.normal(-0.1, 0.05),
                   contrast=rng.uniform(0.05, 0.15), edge_touch=float(rng.random() < 0.2),
                   n_birds=1.0)  # fmt: skip
    elif kind == "clean":
        row = dict(box_frac=rng.uniform(0.4, 0.8), det_conf=rng.uniform(0.8, 0.95),
                   sharpness=rng.uniform(300, 900), exposure=rng.normal(0.1, 0.05),
                   contrast=rng.uniform(0.2, 0.3), edge_touch=0.0, n_birds=1.0)  # fmt: skip
    else:
        row = dict(box_frac=rng.uniform(0.02, 0.6), det_conf=rng.uniform(0.2, 0.95),
                   sharpness=rng.uniform(5, 600), exposure=rng.normal(0, 0.15),
                   contrast=rng.uniform(0.05, 0.3), edge_touch=float(rng.random() < 0.1),
                   n_birds=float(rng.integers(1, 3)))  # fmt: skip
    return {"rel": rel, "species": rel.split("/")[0], **{k: float(v) for k, v in row.items()}}


def rows_of(kind: str, n: int, seed: int = 0, prefix: str = "sp") -> list[dict]:
    rng = np.random.default_rng(seed)
    return [make_row(rng, kind, f"{prefix}/{i}.jpg") for i in range(n)]


@pytest.fixture
def model():
    ref = rows_of("ref", 300, 1)
    cand = rows_of("inat", 300, 2) + rows_of("clean", 300, 3)
    return ts.DomainModel.fit(ref, cand)


def test_domain_weights_favour_reference_like_samples(model):
    ref_w = model.weights(rows_of("ref", 100, 11))
    clean_w = model.weights(rows_of("clean", 100, 12))
    assert ref_w.mean() > 5 * clean_w.mean()
    assert 0.05 <= min(ref_w.min(), clean_w.min()) and max(ref_w.max(), clean_w.max()) <= 20


def test_domain_model_roundtrip(model, tmp_path):
    model.save(tmp_path / "m.json")
    again = ts.DomainModel.load(tmp_path / "m.json")
    rows = rows_of("inat", 20, 5)
    assert np.allclose(model.weights(rows), again.weights(rows))
    assert again.median_sharpness == model.median_sharpness


def test_weighted_sample_prefers_heavy_items():
    w = np.r_[np.full(5, 100.0), np.full(50, 0.05)]
    picks = ts.weighted_sample(w, 5, np.random.default_rng(0))
    assert set(picks) == set(range(5))
    assert len(ts.weighted_sample(w, 500, np.random.default_rng(0))) == 55  # k > n keeps all


def test_selection_is_seeded_and_excludes_clean_shots(model):
    rows = rows_of("inat", 40, 7) + rows_of("clean", 20, 8, prefix="cl")
    rows[0]["n_birds"] = 0.0  # undetected birds can't be matched
    a = ts.select_candidates(rows, model, CFG, "Turdus_migratorius")
    b = ts.select_candidates(rows, model, CFG, "Turdus_migratorius")
    assert [r["rel"] for r in a] == [r["rel"] for r in b]
    assert len(a) == 5
    assert rows[0] not in a
    assert not any(ts.is_clean(r, 0.35, model.median_sharpness) for r in a)
    other = ts.select_candidates(rows, model, CFG, "Corvus_corax")
    assert [r["rel"] for r in other] != [r["rel"] for r in a]


def test_selection_keeps_all_when_few_eligible(model):
    refs = rows_of("ref", 3, 2, prefix="rf")
    kept = ts.select_candidates(rows_of("clean", 10, 1, prefix="cl") + refs, model, CFG, "x")
    assert {r["rel"] for r in refs} <= {r["rel"] for r in kept}  # fewer eligible than k: all kept


def test_rank_norm_handles_ties():
    assert ts.rank_norm([3, 1, 2]).tolist() == [1.0, 0.0, 0.5]
    assert ts.rank_norm([0, 0, 1, 1]).tolist() == [1 / 6, 1 / 6, 5 / 6, 5 / 6]


def test_hardness_ranks_small_blurry_backlit_cut_off_highest():
    easy = rows_of("clean", 30, 1)
    hard = [dict(r, box_frac=0.005, sharpness=2.0, det_conf=0.16, exposure=-0.4, edge_touch=1.0)
            for r in rows_of("ref", 5, 2)]  # fmt: skip
    h = ts.hardness(easy + hard)
    assert h[30:].min() > h[:30].max()
    assert ts.hardness(rows_of("ref", 1)).shape == (1,)


def test_kl_divergence():
    p = np.array([10, 20, 30, 40])
    assert ts.kl_divergence(p, p) == pytest.approx(0.0)
    assert ts.kl_divergence(p, p[::-1]) > 0.1
    assert ts.kl_divergence(p, p * 5) == pytest.approx(0.0, abs=0.01)
    assert math.isfinite(ts.kl_divergence([5, 0, 0], [0, 0, 5]))  # smoothing: no infinities


def test_match_report_is_self_contained_and_favours_matching_set(tmp_path):
    user = rows_of("ref", 200, 1)
    field = rows_of("ref", 200, 2)
    cand = rows_of("clean", 200, 3)
    files = []
    for i in range(3):
        p = tmp_path / "Sp" / f"{i}.jpg"
        p.parent.mkdir(exist_ok=True)
        Image.new("RGB", (60, 40), (i * 80, 10, 10)).save(p)
        files.append(p)
    out = tmp_path / "match.html"
    kl = ts.write_match_report(user, field, cand, files, out=out)
    html = out.read_text(encoding="utf-8")
    assert html.count("<svg") == len(quality.FEATURES)
    assert "data:image/jpeg;base64" in html
    assert "http" not in html
    for feature in ("box_frac", "sharpness", "det_conf"):
        assert kl["field"][feature] < kl["candidates"][feature]


# --- end to end with fakes ---------------------------------------------------------------


@pytest.fixture
def sandbox(tmp_path, monkeypatch):
    """Redirect every path to tmp_path and fake the network + detector."""
    from birdclf.training import fetch

    inat = tmp_path / "inat"
    for name, value in {
        "SAMPLES": tmp_path / "samples",
        "REVIEW": tmp_path / "review",
        "USER_FEATURES": tmp_path / "out" / "user_photo_features.tsv",
        "TEST_SET_MATCH_HTML": tmp_path / "out" / "match.html",
        "INAT_DATA": inat,
        "TEST_CANDIDATES": inat / "test_candidates",
        "FIELD_TEST": inat / "field_test",
        "TEST_SCORES": inat / "test_scores.tsv",
        "FIELD_HARD": inat / "field_hard.txt",
    }.items():
        monkeypatch.setattr(paths, name, value)

    paths.SAMPLES.mkdir()  # stands in for a configured reference folder
    monkeypatch.setitem(CFG["testset"], "reference_folders", [str(paths.SAMPLES)])
    for i, row in enumerate(rows_of("ref", 40, 1)):  # "photos" whose content is their features
        (paths.SAMPLES / f"{i}.jpg").write_text(json.dumps(row))

    species = [(i, f"Genus sp{i}") for i in range(6)]
    calls = []

    def fake_fetch(inat_client, taxon_id, name, cfg):
        calls.append(name)
        folder = paths.TEST_CANDIDATES / name.replace(" ", "_")
        folder.mkdir(parents=True, exist_ok=True)
        r = np.random.default_rng(taxon_id)
        out = []
        for j in range(30):
            row = make_row(r, "clean" if j < 10 else "inat")
            p = folder / f"{j}.jpg"
            p.write_text(json.dumps(row))
            out.append(p)
        return out

    monkeypatch.setattr(fetch, "make_client", lambda cfg: object(), raising=False)
    monkeypatch.setattr(fetch, "species_list", lambda c, m: (species, {}), raising=False)
    monkeypatch.setattr(fetch, "fetch_test_candidates", fake_fetch, raising=False)
    monkeypatch.setattr(
        quality,
        "score_image",
        lambda p, cfg: {
            k: v for k, v in json.loads(p.read_text()).items() if k in quality.FEATURES
        },
    )
    return calls


def test_build_end_to_end_and_resume(sandbox):
    ts.build(CFG)
    folders = sorted(p.name for p in paths.FIELD_TEST.iterdir())
    assert len(folders) == 6
    assert not paths.TEST_CANDIDATES.exists() or not any(paths.TEST_CANDIDATES.iterdir())

    rows = ts.read_tsv(paths.TEST_SCORES)
    assert len(rows) == 30
    model = ts.DomainModel.load()
    assert not any(ts.is_clean(r, 0.35, model.median_sharpness) for r in rows)
    for r in rows:
        assert (paths.FIELD_TEST / r["rel"]).exists()
    hard = paths.FIELD_HARD.read_text().split()
    assert len(hard) == math.ceil(0.34 * 30)
    hardest = sorted(rows, key=lambda r: -r["hardness"])[: len(hard)]
    assert sorted(r["rel"] for r in hardest) == hard
    assert paths.TEST_SET_MATCH_HTML.exists()
    assert len(ts.read_tsv(ts.candidate_scores_path())) == 180  # every candidate, logged once

    n_calls = len(sandbox)
    ts.build(CFG)  # everything is done: nothing is fetched again
    assert len(sandbox) == n_calls
    assert len(ts.read_tsv(paths.TEST_SCORES)) == 30


def test_species_with_nothing_kept_is_not_refetched(sandbox, monkeypatch, model):
    from birdclf.training import fetch

    model.save()  # skips calibration, which needs candidates

    real = fetch.fetch_test_candidates
    monkeypatch.setattr(fetch, "fetch_test_candidates", lambda c, t, n, cfg: [])
    ts.build(CFG, limit=1)  # fetch returns nothing => no rows, but the species is recorded
    assert ts.read_tsv(paths.TEST_SCORES) == []
    monkeypatch.setattr(fetch, "fetch_test_candidates", lambda *a: pytest.fail("refetched"))
    ts.build(CFG, limit=1)
    monkeypatch.setattr(fetch, "fetch_test_candidates", real)


def test_build_needs_reference_photos(sandbox):
    for p in paths.SAMPLES.iterdir():
        p.unlink()
    with pytest.raises(SystemExit):
        ts.build(CFG)


def test_reference_rows_cached_and_skip_no_bird(sandbox, monkeypatch):
    (paths.SAMPLES / "nobird.jpg").write_text(
        json.dumps(dict(make_row(np.random.default_rng(0), "ref"), n_birds=0.0))
    )
    assert len(ts.reference_rows(CFG)) == 40
    monkeypatch.setattr(
        quality, "score_image", lambda p, cfg: pytest.fail("rescored a cached photo")
    )
    assert len(ts.reference_rows(CFG)) == 40
    assert len(ts.read_tsv(paths.USER_FEATURES)) == 41


# --- CUB ----------------------------------------------------------------------------------


def test_cub_class_parsing_and_queries():
    assert ts.parse_cub_class("001.Black_footed_Albatross") == (1, "Black_footed_Albatross")
    assert ts.query_variants("001.Black_footed_Albatross") == [
        "Black-footed Albatross",
        "Black footed Albatross",
    ]
    assert ts.query_variants("067.Anna_Hummingbird") == ["Anna's Hummingbird"]  # override
    assert ts.query_variants("017.Cardinal") == ["Northern Cardinal"]
    assert ts.query_variants("103.Sayornis") == []  # explicitly dropped
    assert ts.query_variants("070.Green_Violetear") == []  # ambiguous after the split
    assert ts.query_variants("182.Yellow_Warbler") == ["Northern Yellow Warbler"]
    assert ts.query_variants("013.Bobolink") == ["Bobolink"]
    assert ts.query_variants("160.Black_throated_Blue_Warbler")[0] == "Black-throated Blue Warbler"


def test_pick_taxon():
    results = [
        {"rank": "genus", "name": "Turdus", "preferred_common_name": "Thrushes"},
        {"rank": "species", "name": "Turdus migratorius",
         "preferred_common_name": "American Robin"},
        {"rank": "species", "name": "Plantae thing", "iconic_taxon_name": "Plantae",
         "preferred_common_name": "Robin plant"},
    ]  # fmt: skip
    assert ts.pick_taxon(results, "American robin") == "Turdus_migratorius"
    assert ts.pick_taxon(results, "Robin plant") is None  # not a bird
    assert ts.pick_taxon(results, "Varied Thrush") is None


def make_cub(root):
    (root / "images").mkdir(parents=True)
    classes = ["001.Black_footed_Albatross", "002.Laysan_Albatross", "103.Sayornis"]
    (root / "classes.txt").write_text("\n".join(f"{i + 1} {c}" for i, c in enumerate(classes)))
    (root / "images.txt").write_text("1 001.A/a.jpg\n2 002.B/b.jpg\n3 103.C/c.jpg\n")
    (root / "image_class_labels.txt").write_text("1 1\n2 2\n3 3\n")
    (root / "bounding_boxes.txt").write_text(
        "1 10.0 20.0 100.0 50.0\n2 0.0 0.0 5.0 5.0\n3 1 1 2 2\n"
    )
    return classes


def test_cub_mapping_uses_cache_and_load_cub_filters(tmp_path, monkeypatch, capsys):
    classes = make_cub(tmp_path / "cub")
    cache = {
        classes[0]: "Phoebastria_nigripes",
        classes[1]: "Phoebastria_immutabilis",
        classes[2]: None,
    }
    monkeypatch.setattr(paths, "CUB_MAP", tmp_path / "cub_map.json")
    paths.CUB_MAP.write_text(json.dumps(cache))
    assert ts.cub_mapping(root=tmp_path / "cub") == cache  # fully cached: no network

    items = ts.load_cub(["Phoebastria_nigripes", "Corvus_corax"], root=tmp_path / "cub")
    assert items == [
        (
            tmp_path / "cub" / "images" / "001.A/a.jpg",
            "Phoebastria_nigripes",
            (10.0, 20.0, 110.0, 70.0),
        )
    ]
    assert "Sayornis" in capsys.readouterr().out  # unmapped class is reported
