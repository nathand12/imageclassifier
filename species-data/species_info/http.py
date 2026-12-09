"""HTTP client for the fetchers: polite User-Agent, per-host rate limits, retries, disk cache.

API responses are cached as JSON under ``<cache>/api/<host>/<sha1>.json`` so a re-run of the
build costs no network calls. Bulk files (spreadsheets, CSVs, zips) go to ``<cache>/downloads``.
"""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path
from urllib.parse import urlencode, urlparse

import requests

DEFAULT_USER_AGENT = "birdclf-species-data/0.1 (bird classifier portfolio project; python-requests)"

# Seconds between requests to one host. iNaturalist asks for <= 1 request/second.
MIN_INTERVAL = {
    "api.inaturalist.org": 1.0,
    "query.wikidata.org": 1.0,
    "en.wikipedia.org": 0.1,
    "commons.wikimedia.org": 0.2,
}
RETRIES = 7
RETRY_STATUS = {429, 500, 502, 503, 504}


class Http:
    def __init__(
        self, cache_dir: Path, user_agent: str = DEFAULT_USER_AGENT, refresh: bool = False
    ):
        self.cache_dir = Path(cache_dir)
        self.refresh = refresh
        self.session = requests.Session()
        self.session.headers["User-Agent"] = user_agent
        self._last_call: dict[str, float] = {}
        self.network_calls = 0

    def _throttle(self, host: str) -> None:
        gap = MIN_INTERVAL.get(host, 0.2)
        elapsed = time.monotonic() - self._last_call.get(host, 0.0)
        if elapsed < gap:
            time.sleep(gap - elapsed)
        self._last_call[host] = time.monotonic()

    def request(self, method: str, url: str, **kwargs) -> requests.Response:
        host = urlparse(url).netloc
        error: Exception | None = None
        for attempt in range(RETRIES):
            self._throttle(host)
            self.network_calls += 1
            wait = min(60.0, 2.0**attempt)
            try:
                resp = self.session.request(method, url, timeout=120, **kwargs)
            except requests.RequestException as exc:
                error = exc
            else:
                if resp.status_code < 400:
                    return resp
                if resp.status_code not in RETRY_STATUS:
                    resp.raise_for_status()
                error = requests.HTTPError(f"HTTP {resp.status_code} for {url}", response=resp)
                retry_after = resp.headers.get("Retry-After", "")
                if retry_after.isdigit():
                    wait = max(wait, float(retry_after))
            time.sleep(wait)
        assert error is not None
        raise error

    def get_json(self, url: str, params: dict | None = None, data: dict | None = None):
        """GET (or POST when ``data`` is given) a JSON endpoint, cached on disk."""
        full = url + ("?" + urlencode(sorted((params or {}).items())) if params else "")
        key_src = full + ("\n" + urlencode(sorted(data.items())) if data else "")
        key = hashlib.sha1(key_src.encode("utf-8")).hexdigest()
        path = self.cache_dir / "api" / urlparse(url).netloc / f"{key}.json"
        if path.exists() and not self.refresh:
            return json.loads(path.read_text(encoding="utf-8"))
        if data is None:
            resp = self.request("GET", url, params=params)
        else:
            resp = self.request("POST", url, params=params, data=data)
        payload = resp.json()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        tmp.write_text(json.dumps(payload), encoding="utf-8")
        tmp.replace(path)
        return payload

    def download(self, url: str, name: str) -> Path:
        """Download a bulk file once into the cache and return its path."""
        path = self.cache_dir / "downloads" / name
        if path.exists():
            return path
        path.parent.mkdir(parents=True, exist_ok=True)
        print(f"  downloading {name} ...", flush=True)
        resp = self.request("GET", url, stream=True)
        tmp = path.with_suffix(path.suffix + ".part")
        with open(tmp, "wb") as f:
            for chunk in resp.iter_content(1 << 20):
                f.write(chunk)
        tmp.replace(path)
        return path
