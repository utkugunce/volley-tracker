"""Shrink review, audited acceptance, freshness bookkeeping and publishing chains. Offline."""
import json
from pathlib import Path

import pytest

from scripts import scrape_all_provinces as scraper
from tests.test_scrape_safety import (ANKARA, KEY, cached_for, ok, page, run,  # noqa: F401
                                      scrape_ankara, workspace)

ROOT = Path(__file__).resolve().parent.parent
CASES = {c["slug"]: c for c in json.loads((ROOT / "tests/fixtures/shrink_cases.json").read_text(encoding="utf-8"))}


def assess(slug):
    case = CASES[slug]
    return scraper.assess_snapshot(slug, case["name"], case["previous"],
                                   case["new"]["matches"], case["new"]["standings"])


# --- the four historical changes --------------------------------------------

def test_ordu_school_games_are_explained_by_current_keywords():
    review = assess("ordu")
    assert not review["held"]
    assert len(review["explained"]) == 8


def test_gaziantep_holds_only_the_one_unexplained_match():
    review = assess("gaziantep")
    assert review["held"]
    assert len(review["explained"]) == 15  # superseded 1. Lig
    assert [(m["home_team"], m["date"]) for m in review["missing"]] == [
        ("Gaziantep Büyükşehir Belediyespor U18", "2027-01-02")]


def test_kirsehir_temporary_source_loss_is_held():
    review = assess("kirsehir")
    assert review["held"]
    assert (len(review["missing"]), len(review["explained"])) == (8, 0)


def test_elazig_manual_removal_is_not_provable_so_it_is_held():
    review = assess("elazig")
    assert review["held"]
    assert (len(review["missing"]), len(review["explained"])) == (23, 0)
    assert len(review["standings_lost"]) == 3


def test_rescheduled_match_is_not_missing():
    case = CASES["gaziantep"]
    moved = [dict(m, date="2027-03-01") for m in case["new"]["matches"]]
    review = scraper.assess_snapshot("gaziantep", "Gaziantep", case["new"], moved, case["new"]["standings"])
    assert not review["held"]


def test_development_league_names_are_not_treated_as_excluded():
    previous = {"matches": [{"date": "2026-10-01", "category": "Genç Kızlar Gelişim Ligi",
                             "group": "Tek Grup", "home_team": "A", "away_team": "B"}]}
    assert scraper.assess_snapshot("van", "Van", previous, [], {})["held"]


# --- authorised, audited acceptance ------------------------------------------

def held_fingerprint(workspace, monkeypatch):
    result, _, _ = scrape_ankara(workspace, monkeypatch, page(19))
    assert result["review"]["missing"][0]["home_team"] == "Ev 19"
    return result["review"]["fingerprint"]


def test_matching_fingerprint_accepts_exactly_that_loss(workspace, monkeypatch):
    fingerprint = held_fingerprint(workspace, monkeypatch)
    result, file, _ = scrape_ankara(workspace, monkeypatch, page(19), accept_shrink=fingerprint)
    assert len(json.loads(file.read_text(encoding="utf-8"))["matches"]) == 19
    assert result["accepted_shrink"]["fingerprint"] == fingerprint


def test_fingerprint_does_not_cover_further_losses(workspace, monkeypatch):
    fingerprint = held_fingerprint(workspace, monkeypatch)
    result, file, before = scrape_ankara(workspace, monkeypatch, page(18), accept_shrink=fingerprint)
    assert file.read_bytes() == before
    assert result["review"]["fingerprint"] != fingerprint


def test_nothing_parsed_can_never_be_accepted(workspace, monkeypatch):
    result, _, _ = scrape_ankara(workspace, monkeypatch, page(0, standings=False))
    fingerprint = result["review"]["fingerprint"]
    result, file, before = scrape_ankara(workspace, monkeypatch, page(0, standings=False),
                                         accept_shrink=fingerprint)
    assert file.read_bytes() == before
    assert "accepted_shrink" not in result


def test_accepted_and_rule_removals_are_written_to_the_audit_log(run, workspace):
    def scrape(city):
        return dict(ok(city), accepted_shrink={"fingerprint": city["accept_shrink"], "missing": ["m"]},
                    excluded_by_rule=["school"])
    assert run("--city", "ankara", "--local-only", "--accept-shrink", "abc123",
               "--reason", "TVF cancelled it", scrape=scrape) == 0
    log = json.loads((workspace / "data" / "scrape-overrides.json").read_text(encoding="utf-8"))
    assert [(e["kind"], e["city"]) for e in log] == [("operator", "ankara"), ("current-rule", "ankara")]
    assert (log[0]["reason"], log[0]["fingerprint"]) == ("TVF cancelled it", "abc123")
    saved = json.loads(run.index.read_text())["cities"][0]
    assert "accepted_shrink" not in saved and "excluded_by_rule" not in saved


# --- last attempt vs last complete success -----------------------------------

def index(run):
    return json.loads(run.index.read_text())


def by_slug(run):
    return {c["slug"]: c for c in index(run)["cities"]}


def test_partial_run_keeps_last_success_and_updated_at(run):
    assert run("--local-only") == 0
    first = index(run)
    assert first["refresh_state"] == "success"
    assert first["updated_at"] == first["last_success_at"] == first["last_attempt_at"]

    def held(city):
        result = ok(city)
        if result["slug"] == "izmir":
            result.update(fetch_status="cached", fetch_error="eksik", incomplete=True)
        return result

    assert run("--local-only", "--force", scrape=held) == scraper.EXIT_PARTIAL
    second, cities = index(run), by_slug(run)
    assert second["refresh_state"] == "partial"
    assert second["updated_at"] == second["last_success_at"] == first["last_success_at"]
    assert second["last_attempt_at"] > first["last_attempt_at"]
    assert cities["izmir"]["refresh_state"] == "partial"
    assert cities["izmir"]["last_success_at"] == first["cities"][1]["last_success_at"]
    assert cities["ankara"]["refresh_state"] == "success"
    assert cities["ankara"]["last_success_at"] == second["last_attempt_at"]


def test_failed_city_without_index_history_uses_its_snapshot_timestamp(run, workspace):
    (workspace / "data" / "cities" / "izmir.json").write_text(
        json.dumps({"last_success_at": "2026-12-01T10:00:00+00:00"}))
    run("--local-only", scrape=cached_for("izmir"))
    assert by_slug(run)["izmir"]["last_success_at"] == "2026-12-01T10:00:00+00:00"
    assert by_slug(run)["izmir"]["refresh_state"] == "failed"


def test_single_city_run_cannot_claim_a_complete_refresh(run):
    run("--local-only")
    first = index(run)
    run("--local-only", "--city", "ankara")
    after = index(run)
    assert after["last_success_at"] == first["last_success_at"]
    assert after["last_scan_at"] == first["last_scan_at"]


def test_cooldown_counts_attempts_and_skip_leaves_data_untouched(run):
    run("--local-only", scrape=cached_for("izmir"))  # partial: updated_at does not advance
    before = run.index.read_bytes()
    assert run("--local-only") == scraper.EXIT_SKIPPED
    assert run.index.read_bytes() == before


# --- publishing chains --------------------------------------------------------

def read(path):
    return (ROOT / path).read_text(encoding="utf-8").replace("\r\n", "\n")


def test_github_chain_publishes_only_through_git_and_never_pushes_directly():
    workflow = read(".github/workflows/scrape-sync.yml")
    assert "workflow_dispatch" in workflow and "schedule:" not in workflow
    assert "scrape_all_provinces.py --local-only" in workflow
    for forbidden in ("--push-supabase", "--accept-shrink", "import_json_to_supabase"):
        assert forbidden not in workflow
    importer = read(".github/workflows/supabase-import.yml")
    assert "branches: [main]" in importer and "data/cities/**" in importer


def test_partial_run_does_not_let_the_freshness_step_block_publishing():
    workflow = read(".github/workflows/scrape-sync.yml")
    assert 'check_data_freshness.py || [ "$PARTIAL" = "true" ]' in workflow
    assert "Report skipped scrape" in workflow


@pytest.mark.parametrize("file", sorted((ROOT / "data" / "cities").glob("*.json")), ids=lambda f: f.stem)
def test_current_data_compared_with_itself_is_never_held(file):
    data = json.loads(file.read_text(encoding="utf-8"))
    review = scraper.assess_snapshot(file.stem, data.get("city", file.stem), data,
                                     data.get("matches", []), data.get("standings", {}))
    assert not review["held"], review["missing"][:3]


def test_a_team_mapping_update_is_not_a_loss(monkeypatch):
    def rename(matches, standings, city):
        for match in matches:
            match["home_team"] = match["home_team"].replace("Eski", "Yeni")
    monkeypatch.setattr(scraper, "apply_volleybox_names", rename)
    old = {"date": "2026-10-01", "category": "C", "group": "G", "home_team": "Eski", "away_team": "B"}
    new = dict(old, home_team="Yeni")
    assert not scraper.assess_snapshot("van", "Van", {"matches": [old]}, [new], {})["held"]
