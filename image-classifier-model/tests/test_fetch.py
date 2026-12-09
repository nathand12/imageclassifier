import hashlib

import pytest

from birdclf import paths
from birdclf.training import fetch


def test_split_for_is_deterministic_and_matches_hash_buckets():
    for user in ("alice", "bob", "carol"):
        h = int(hashlib.md5(user.encode()).hexdigest(), 16) % 100
        expected = "val" if h < 12 else "test" if h < 25 else "train"
        assert fetch.split_for(user) == expected == fetch.split_for(user)


def test_split_for_bucket_proportions():
    counts = {"train": 0, "val": 0, "test": 0}
    n = 20000
    for i in range(n):
        counts[fetch.split_for(f"user{i}")] += 1
    assert abs(counts["val"] / n - 0.12) < 0.02
    assert abs(counts["test"] / n - 0.13) < 0.02
    assert abs(counts["train"] / n - 0.75) < 0.02


def test_split_for_custom_percentages():
    assert fetch.split_for("anyone", val_percent=100, test_percent=0) == "val"
    assert fetch.split_for("anyone", val_percent=0, test_percent=100) == "test"
    assert fetch.split_for("anyone", val_percent=0, test_percent=0) == "train"


def test_photo_url_swaps_size_token():
    base = "https://inaturalist-open-data.s3.amazonaws.com/photos/123/square.jpg"
    assert fetch.photo_url(base, "large").endswith("/photos/123/large.jpg")
    assert fetch.photo_url(base.replace("jpg", "jpeg"), "original").endswith("/original.jpeg")
    assert fetch.photo_url(base.replace("jpg", "png"), "medium").endswith("/medium.png")
    assert (
        fetch.photo_url("https://x/photos/1/medium.jpg", "small") == "https://x/photos/1/small.jpg"
    )


class FakeINat:
    """Serves canned observations; pages hold 200 each like the real API."""

    def __init__(self, observations):
        self.observations = observations

    def get(self, path, page=1, per_page=200, **_):
        chunk = self.observations[(page - 1) * per_page : page * per_page]
        return {"results": chunk}

    def download(self, photo):
        return False


def _obs(i, login, n_photos=2):
    photos = [
        {
            "id": i * 10 + k,
            "url": f"https://x/photos/{i * 10 + k}/square.jpg",
            "license_code": "cc0",
        }
        for k in range(n_photos)
    ]
    return {"id": i, "user": {"login": login}, "photos": photos}


CFG = {
    "fetch": {
        "photo_license": "cc0,CC-BY",
        "val_percent": 12,
        "test_percent": 13,
        "photo_size": "large",
        "test_photo_size": "original",
    }
}


def test_collect_photos_buckets_by_observer():
    inat = FakeINat([_obs(i, f"user{i}") for i in range(1, 400)])
    photos = fetch.collect_photos(inat, 1, "Genus species", CFG, quota=50, test_quota=30)
    train_val = [p for p in photos if p.split != "test"]
    test = [p for p in photos if p.split == "test"]
    assert len(train_val) == 50 and len({p.obs_id for p in train_val}) == 50
    assert all(p.photo_id == p.obs_id * 10 for p in train_val)  # first photo only
    assert all(p.url.endswith("/large.jpg") for p in train_val)
    assert len(test) == 30 and all(p.url.endswith("/original.jpg") for p in test)
    assert {p.photo_id % 10 for p in test} == {0, 1}  # all photos of test observations
    assert all(p.species == "Genus_species" for p in photos)
    assert all(len(p.user_hash) == 32 and "user" not in p.user_hash for p in photos)


def test_collect_photos_counts_existing_photos_toward_quota():
    login = next(u for u in (f"u{i}" for i in range(100)) if fetch.split_for(u) == "train")
    inat = FakeINat([_obs(i, login) for i in range(1, 50)])
    got = fetch.collect_photos(inat, 1, "A b", CFG, quota=10, test_quota=0)
    assert len(got) == 10
    have = {p.stem for p in got[:4]}
    again = fetch.collect_photos(inat, 1, "A b", CFG, quota=10, test_quota=0, have=have)
    assert [p.stem for p in again] == [p.stem for p in got[4:]]


def test_manifest_has_header_and_legacy_file_is_set_aside(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "MANIFEST", tmp_path / "manifest.tsv")
    paths.MANIFEST.write_text("train\tAbc_def\t123\n", encoding="utf-8")
    photo = fetch.Photo("train", "Abc_def", 1, 2, "h" * 32, "cc0", "https://x/large.jpg")
    fetch._append_manifest([photo])
    lines = paths.MANIFEST.read_text(encoding="utf-8").splitlines()
    assert lines[0].split("\t") == fetch.MANIFEST_FIELDS
    assert lines[1].split("\t") == [
        "train",
        "Abc_def",
        "1",
        "2",
        "h" * 32,
        "cc0",
        "https://x/large.jpg",
    ]
    assert (tmp_path / "manifest_legacy.tsv").read_text(encoding="utf-8") == "train\tAbc_def\t123\n"
    fetch._append_manifest([photo])  # header is not repeated
    assert len(paths.MANIFEST.read_text(encoding="utf-8").splitlines()) == 3


def test_collect_photos_skips_photos_with_other_licenses():
    login = next(u for u in (f"u{i}" for i in range(100)) if fetch.split_for(u) == "train")
    obs = _obs(1, login, n_photos=3)
    obs["photos"][0]["license_code"] = "cc-by-nd"  # not allowed
    obs["photos"][1]["license_code"] = "CC-BY"  # allowed, case-insensitive
    obs["photos"][2]["license_code"] = None  # unlicensed
    only_bad = _obs(2, login, n_photos=1)
    only_bad["photos"][0]["license_code"] = "cc-by-nc-sa"
    got = fetch.collect_photos(FakeINat([obs, only_bad]), 1, "A b", CFG, quota=5, test_quota=0)
    assert [p.photo_id for p in got] == [11]  # first photo that passes, nothing from obs 2

    tlogin = next(u for u in (f"u{i}" for i in range(100)) if fetch.split_for(u) == "test")
    tobs = _obs(3, tlogin, n_photos=3)
    tobs["photos"][1]["license_code"] = "all-rights"
    got = fetch.collect_photos(FakeINat([tobs]), 1, "A b", CFG, quota=0, test_quota=10)
    assert [p.photo_id for p in got] == [30, 32]


def test_fetch_test_candidates_returns_empty_list_when_nothing_found(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "MANIFEST", tmp_path / "manifest.tsv")
    cfg = {"fetch": {**CFG["fetch"], "test_candidates_per_species": 5, "workers": 2}}
    assert fetch.fetch_test_candidates(FakeINat([]), 1, "A b", cfg) == []


def test_test_candidates_only_after_inat2021(tmp_path, monkeypatch):
    seen = {}

    class Spy(FakeINat):
        def get(self, path, **params):
            seen.update(params)
            return super().get(path, **params)

    monkeypatch.setattr(fetch.paths, "MANIFEST", tmp_path / "manifest.tsv")
    cfg = {
        "fetch": {
            **CFG["fetch"],
            "test_candidates_per_species": 5,
            "workers": 2,
            "test_created_after": "2021-01-01",
        }
    }
    fetch.fetch_test_candidates(Spy([]), 1, "A b", cfg)
    assert seen["created_d1"] == "2021-01-01"


class _Resp:
    def __init__(self, status, payload=None):
        self.status_code, self._payload = status, payload or {"results": []}

    def raise_for_status(self):
        import requests

        if self.status_code >= 400:
            raise requests.HTTPError(f"HTTP {self.status_code}", response=self)

    def json(self):
        return self._payload


class _Session:
    def __init__(self, outcomes):
        self.outcomes, self.calls = list(outcomes), 0

    def get(self, *a, **k):
        self.calls += 1
        out = self.outcomes.pop(0)
        if isinstance(out, Exception):
            raise out
        return out


def _client(outcomes, monkeypatch):
    monkeypatch.setattr(fetch.time, "sleep", lambda s: None)
    inat = fetch.INat({})
    inat.session = _Session(outcomes)
    return inat


def test_api_get_retries_dropped_connections_and_server_errors(monkeypatch):
    import requests

    outcomes = [requests.ConnectionError("reset"), _Resp(503), _Resp(429), _Resp(200, {"ok": 1})]
    inat = _client(outcomes, monkeypatch)
    assert inat.get("observations") == {"ok": 1}
    assert inat.session.calls == 4


def test_api_get_does_not_retry_client_errors(monkeypatch):
    import requests

    inat = _client([_Resp(404), _Resp(200)], monkeypatch)
    with pytest.raises(requests.HTTPError):
        inat.get("observations")
    assert inat.session.calls == 1


def test_api_get_gives_up_after_retries(monkeypatch):
    import requests

    inat = _client([requests.ConnectionError("down")] * fetch.API_RETRIES, monkeypatch)
    with pytest.raises(requests.ConnectionError):
        inat.get("observations")
    assert inat.session.calls == fetch.API_RETRIES


class _Bytes(_Resp):
    content = b"jpeg"


def _photo(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "INAT_DATA", tmp_path)
    return fetch.Photo("train", "Anas_platyrhynchos", 1, 2, "u", "cc-by", "http://x/1.jpg")


def test_photo_download_waits_out_a_short_outage(tmp_path, monkeypatch):
    import requests

    waits = []
    inat = _client([requests.ConnectionError("asleep")] * 3 + [_Bytes(200)], monkeypatch)
    monkeypatch.setattr(fetch.time, "sleep", waits.append)
    photo = _photo(tmp_path, monkeypatch)
    assert inat.download(photo) and photo.dest.read_bytes() == b"jpeg"
    assert waits == [2, 4, 8]


def test_photo_download_skips_after_retries(tmp_path, monkeypatch):
    import requests

    inat = _client([requests.ConnectionError("down")] * fetch.PHOTO_RETRIES, monkeypatch)
    photo = _photo(tmp_path, monkeypatch)
    assert not inat.download(photo) and not photo.dest.exists()
    assert inat.session.calls == fetch.PHOTO_RETRIES
