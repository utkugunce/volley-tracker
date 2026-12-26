# Known scraper issues

Found while testing raw capture, present in `71b0effb`, **not fixed** here.

## 1. A truncated TVF reply raises instead of using the city's safeguard

A league or competition reply that ends inside an `updatePanel` token (for example `1|updatePanel`) makes `scrape_single_city` raise `IndexError` at `tokens[i+2]`.

- With `--city` or a full run, the thread pool catches it and records the city as failed. The city file is not rewritten, but the normal "keep previous data" path and its review fingerprint are bypassed.

## 2. The merge drops the empty Volleybox object of an unlinked match

`merge_volleybox_data` only carries objects with `synced: true`. An unlinked match that had the empty placeholder (`synced: false`, `has_score: false`, `discrepancy`, null fields) comes back with no `volleybox` key. No URL or match ID is affected.

## Reproduce (no network)

```python
# save as repro.py outside the repository, run from the repository root
import json, sys, tempfile, types
from pathlib import Path
sys.path.insert(0, str(Path.cwd()))
from scripts import scrape_all_provinces as s

work = Path(tempfile.mkdtemp()); (work / "data/cities").mkdir(parents=True)
s.BASE_DIR, s.CITIES_DIR, s.FIXTURES_JSON = work, work / "data/cities", work / "data/fixtures.json"
reply = lambda t: s.httpx.Response(200, text=t, request=s.httpx.Request("GET", "https://x"))
s.httpx.Client = lambda **kw: types.SimpleNamespace(
    get=lambda u: reply(""),
    post=lambda u, data=None, **k: reply("1|updatePanel" if data["__EVENTTARGET"].endswith("ddlskume") else ""))
try:
    s.scrape_single_city({"ilid": "06", "name": "Ankara", "url": "https://ankara.voleyboliltemsilciligi.com"})
except IndexError as ex:
    print("1:", ex)

row = {"home_team": "A", "away_team": "B", "date": "2027-01-10"}
f = work / "data/cities/x.json"
f.write_text(json.dumps({"matches": [dict(row, volleybox={"synced": False, "has_score": False})]}), encoding="utf-8")
print("2:", s.merge_volleybox_data([dict(row)], f)[0].get("volleybox"))
```
