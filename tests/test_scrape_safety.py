"""Regression tests: snapshot preservation (F4), run exit status (F7), Supabase opt-in (F16).

Fully offline: every TVF request, Volleybox sync and importer call is faked.
"""
import json
import subprocess
import sys
from datetime import datetime
from types import SimpleNamespace

import pytest

from scripts import scrape_all_provinces as scraper

CATEGORY = "Genç Kızlar Süper Lig"
KEY = f"{CATEGORY} - A Grubu"
ANKARA = {"ilid": "6", "url": "https://ankara.voleyboliltemsilciligi.com"}


def previous_snapshot(count=20):
    return {
        "updated_at": "2020-01-01",
        "standings": {KEY: [{"team": "A", "points": 3}]},
        "matches": [
            {"id": f"old-{i}", "date": "2026-10-01", "category": CATEGORY, "group": "A Grubu",
             "home_team": f"Ev {i}", "away_team": f"Dep {i}", "volleybox": {"synced": True, "match_id": i}}
            for i in range(count)
        ],
    }


def page(match_count, standings=True):
    cells = lambda values: "<tr>" + "".join(f"<td>{v}</td>" for v in values) + "</tr>"
    html = ""
    if standings:
        html += ('<table id="icerik_GvTemplate_1"><tr></tr>'
                 + cells(["1", "Alfa", "1", "1", "0", "3", "0", "3"]) + "</table>")
    if match_count:
        rows = "".join(
            cells([str(i), "05.10.2026", f"{10 + i % 10}:00", "Salon", f"Ev {i}", "", "", f"Dep {i}", ""])
            for i in range(match_count))
        html += f'<table id="icerik_gvmusabakaliste"><tr></tr>{rows}</table>'
    return f"1|updatePanel|p|{html}|"


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    cities = tmp_path / "data" / "cities"
    cities.mkdir(parents=True)
    monkeypatch.setattr(scraper, "BASE_DIR", tmp_path)
    monkeypatch.setattr(scraper, "CITIES_DIR", cities)
    monkeypatch.setattr(scraper, "CITIES_INDEX_JSON", tmp_path / "data" / "cities.json")
    monkeypatch.setattr(scraper, "FIXTURES_JSON", tmp_path / "data" / "fixtures.json")
    return tmp_path


def fake_tvf(monkeypatch, group_page):
    def post(url, data=None, **kwargs):
        target = data["__EVENTTARGET"]
        if target.endswith("ddlSyarismaadi"):
            text = group_page
        elif target.endswith("ddlskume") and data["ctl00$icerik$ddlskume"] == "GKSL":
            text = ('1|updatePanel|p|<select id="icerik_ddlSyarismaadi">'
                    '<option value="7">Genç Kızlar Süper Lig A Grubu</option></select>|')
        else:
            text = ""
        return scraper.httpx.Response(200, text=text, request=scraper.httpx.Request("POST", url))

    def get(url):
        return scraper.httpx.Response(200, text="", request=scraper.httpx.Request("GET", url))

    monkeypatch.setattr(scraper.httpx, "Client", lambda **kw: SimpleNamespace(get=get, post=post))


def scrape_ankara(workspace, monkeypatch, group_page, previous=20, **city):
    file = workspace / "data" / "cities" / "ankara.json"
    file.write_text(json.dumps(previous_snapshot(previous)), encoding="utf-8")
    before = file.read_bytes()
    fake_tvf(monkeypatch, group_page)
    result = scraper.scrape_single_city({**ANKARA, **city})
    return result, file, before


# --- F4: keep the last known-good snapshot -----------------------------------

@pytest.mark.parametrize("group_page", [
    pytest.param(page(0), id="standings-without-match-table"),
    pytest.param(page(0, standings=False), id="nothing-parsed"),
    pytest.param(page(9), id="more-than-half-lost"),
    pytest.param(page(17), id="three-unknown-lost"),
    pytest.param(page(19), id="a-single-unknown-lost"),
    pytest.param(page(20, standings=False), id="standings-vanished"),
])
def test_incomplete_scrape_keeps_previous_snapshot(workspace, monkeypatch, group_page):
    result, file, before = scrape_ankara(workspace, monkeypatch, group_page)
    assert file.read_bytes() == before
    assert result["fetch_status"] == "cached"
    assert result["matches_count"] == 20


@pytest.mark.parametrize("count", [20, 25])
def test_complete_scrape_replaces_snapshot(workspace, monkeypatch, count):
    result, file, _ = scrape_ankara(workspace, monkeypatch, page(count))
    assert len(json.loads(file.read_text(encoding="utf-8"))["matches"]) == count
    assert "fetch_status" not in result


def test_incomplete_istanbul_scrape_keeps_both_snapshots(workspace, monkeypatch):
    city_file = workspace / "data" / "cities" / "istanbul.json"
    fixtures = workspace / "data" / "fixtures.json"
    for file in (city_file, fixtures):
        file.write_text(json.dumps(previous_snapshot()), encoding="utf-8")
    before = city_file.read_bytes(), fixtures.read_bytes()
    monkeypatch.setattr(scraper, "fetch_istanbul_live_data",
                        lambda: {"matches": [], "standings": {KEY: [{"team": "A"}]}})
    result = scraper.scrape_single_city({"ilid": "34", "url": "https://istanbul.voleyboliltemsilciligi.com"})
    assert (city_file.read_bytes(), fixtures.read_bytes()) == before
    assert result["fetch_status"] == "cached"


def test_failure_without_cache_is_marked_failed(workspace, monkeypatch):
    monkeypatch.setattr(scraper.httpx, "Client", lambda **kw: SimpleNamespace(
        get=lambda url: SimpleNamespace(status_code=503)))
    assert scraper.scrape_single_city(ANKARA)["fetch_status"] == "failed"


# --- F7 and F16: run outcome, exit code and remote writes --------------------

def ok(city):
    return {"ilid": city["ilid"], "name": city["name"], "slug": city["url"].split("//")[1].split(".")[0],
            "status": "Aktif (1 Maç Mevcut)", "matches_count": 1, "standings_count": 0, "data_file": None}


@pytest.fixture
def run(workspace, monkeypatch):
    """Run main() over two fake cities; returns the exit code and records remote calls."""
    calls = []
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-present-not-a-secret")
    (workspace / "scripts").mkdir()
    (workspace / "scripts" / "import_json_to_supabase.mjs").write_text("")
    cities = [{"ilid": "6", "url": "https://ankara.voleyboliltemsilciligi.com"},
              {"ilid": "35", "url": "https://izmir.voleyboliltemsilciligi.com"}]
    monkeypatch.setattr(scraper.httpx, "get", lambda *a, **kw: SimpleNamespace(
        json=lambda: cities, raise_for_status=lambda: None))
    monkeypatch.setitem(sys.modules, "scripts.sync_volleybox_matches",
                        SimpleNamespace(main=lambda: calls.append("volleybox")))

    def importer(*a, **kw):
        calls.append("supabase")
        return SimpleNamespace(returncode=calls.importer_code, stderr="boom")

    class Calls(list):
        importer_code = 0

    calls = Calls()
    monkeypatch.setattr(subprocess, "run", importer)

    def invoke(*argv, scrape=ok):
        monkeypatch.setattr(scraper, "scrape_single_city", scrape)
        return scraper.main(list(argv))

    invoke.calls = calls
    invoke.status = lambda: json.loads((workspace / "data" / "scrape-status.json").read_text())["status"]
    invoke.index = workspace / "data" / "cities.json"
    return invoke


def cached_for(*slugs):
    def scrape(city):
        result = ok(city)
        if result["slug"] in slugs:
            result.update(status="Önbellek: eksik", fetch_status="cached", fetch_error="eksik")
        return result
    return scrape


def test_full_success_exits_zero_without_writing_to_supabase(run):
    assert run() == scraper.EXIT_SUCCESS == 0
    assert run.status() == "success"
    assert run.calls == ["volleybox"]


def test_supabase_is_written_only_on_explicit_opt_in(run):
    assert run("--push-supabase") == 0
    assert run.calls == ["volleybox", "supabase"]


def test_failed_opt_in_import_is_a_failure(run):
    run.calls.importer_code = 1
    assert run("--push-supabase") == scraper.EXIT_FAILURE


def test_local_only_cannot_be_combined_with_push(run):
    with pytest.raises(SystemExit):
        run("--local-only", "--push-supabase")
    assert run.calls == []


def test_one_cached_city_is_partial(run):
    assert run("--local-only", scrape=cached_for("ankara")) == scraper.EXIT_PARTIAL == 3
    assert run.status() == "partial"


def test_all_cities_failing_is_a_failure_with_no_remote_calls(run):
    assert run("--push-supabase", scrape=cached_for("ankara", "izmir")) == scraper.EXIT_FAILURE == 1
    assert run.status() == "failure"
    assert run.calls == []


def test_crashing_city_stays_in_the_index_and_is_partial(run):
    run("--local-only")

    def crash(city):
        if "izmir" in city["url"]:
            raise ValueError("boom")
        return ok(city)

    assert run("--local-only", "--force", scrape=crash) == scraper.EXIT_PARTIAL
    saved = {c["slug"]: c for c in json.loads(run.index.read_text())["cities"]}
    assert saved["izmir"]["matches_count"] == 1
    assert saved["izmir"]["fetch_status"] == "failed"


def test_volleybox_sync_error_is_partial(run, monkeypatch):
    def boom():
        raise RuntimeError("blocked")
    monkeypatch.setitem(sys.modules, "scripts.sync_volleybox_matches", SimpleNamespace(main=boom))
    assert run() == scraper.EXIT_PARTIAL


def test_cooldown_is_reported_as_skipped(run):
    run.index.parent.mkdir(parents=True, exist_ok=True)
    run.index.write_text(json.dumps({"updated_at": datetime.now().astimezone().isoformat()}))
    assert run("--push-supabase") == scraper.EXIT_SKIPPED == 4
    assert run.calls == []


@pytest.mark.parametrize("payload", [[], {"error": "down"}])
def test_unusable_city_directory_fails_without_emptying_the_index(run, monkeypatch, payload):
    run.index.parent.mkdir(parents=True, exist_ok=True)
    run.index.write_text('{"updated_at": "2020-01-01", "cities": [{"slug": "ankara"}]}')
    before = run.index.read_bytes()
    monkeypatch.setattr(scraper.httpx, "get", lambda *a, **kw: SimpleNamespace(
        json=lambda: payload, raise_for_status=lambda: None))
    assert run() == scraper.EXIT_FAILURE
    saved, original = json.loads(run.index.read_text()), json.loads(before)
    assert (saved["cities"], saved["updated_at"]) == (original["cities"], original["updated_at"])
    assert saved["refresh_state"] == "failed"


def test_unknown_city_argument_is_a_failure(run):
    assert run("--city", "nowhere") == scraper.EXIT_FAILURE


@pytest.mark.parametrize("argv", [
    ("--accept-shrink", "abc", "--reason", "x"),           # no city
    ("--city", "ankara", "--accept-shrink", "abc"),        # no reason
    ("--city", "ankara", "--accept-shrink"),               # no fingerprint
])
def test_accept_shrink_requires_city_fingerprint_and_reason(run, argv):
    with pytest.raises(SystemExit):
        run(*argv)


def test_single_held_city_is_partial_not_failure(run):
    def held(city):
        return dict(ok(city), fetch_status="cached", fetch_error="eksik", incomplete=True)
    assert run("--city", "ankara", "--local-only", scrape=held) == scraper.EXIT_PARTIAL
