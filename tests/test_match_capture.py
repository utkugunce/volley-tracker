"""Private raw-row capture (scripts/match_source.py): off by default, never touches published data."""
import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

from scripts import match_source, source_snapshot
from scripts import scrape_all_provinces as scraper
from tests.test_scrape_safety import ANKARA, previous_snapshot, workspace  # noqa: F401


def row(no, date, home, away, cells=9):
    return [no, date, "10:00" if date else "", "Salon", home, "", "", away, ""][:cells]


def group_page(*rows):
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    return f'1|updatePanel|p|<table id="icerik_gvmusabakaliste"><tr><th>x</th></tr>{body}</table>|'


ROWS = (row("1", "05.10.2026", "(H) EV 0", "DEP 0"), row("2", "", "EV 1", "DEP 1"))


EMPTY_LEAGUE = '1|updatePanel|p|<select id="icerik_ddlSyarismaadi"></select>|'
LEAGUE = ('1|updatePanel|p|<select id="icerik_ddlSyarismaadi">'
          '<option value="7">Genç Kızlar Süper Lig A Grubu</option></select>|')


def site(monkeypatch, group_page, league_reply=None):
    """A TVF stand-in that records every request it gets."""
    requests = []

    def reply(text):
        return scraper.httpx.Response(200, text=text, request=scraper.httpx.Request("GET", "https://x"))

    def post(url, data=None, **kwargs):
        target, kume = data["__EVENTTARGET"], data.get("ctl00$icerik$ddlskume")
        requests.append((target, kume, data.get("ctl00$icerik$ddlSyarismaadi")))
        if target.endswith("ddlSyarismaadi"):
            return reply(group_page)
        if target.endswith("ddlskume"):
            if league_reply is not None:
                return reply(league_reply)
            return reply(LEAGUE if kume == "GKSL" else EMPTY_LEAGUE)
        return reply("")

    def get(url):
        requests.append(("GET", url))
        return reply("")

    monkeypatch.setattr(scraper.httpx, "Client", lambda **kw: SimpleNamespace(get=get, post=post))
    return requests


def run(workspace, monkeypatch, page, out=None):
    file = workspace / "data" / "cities" / "ankara.json"
    file.write_text(json.dumps(previous_snapshot(1)), encoding="utf-8")
    if out:
        monkeypatch.setenv("VOLLEY_CAPTURE_DIR", str(out))
    site(monkeypatch, page)
    scraper.scrape_single_city(dict(ANKARA))
    return {p.relative_to(workspace).as_posix(): p.read_bytes() for p in (workspace / "data").rglob("*.json")}


def snapshots(out):
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted((out / "ankara").glob("*.json"))]


def index(out):
    return [json.loads(line) for line in (out / "ankara" / "index.jsonl").read_text(encoding="utf-8").splitlines()]


@pytest.fixture(autouse=True)
def off(monkeypatch):
    monkeypatch.delenv("VOLLEY_CAPTURE_DIR", raising=False)


@pytest.fixture
def out(tmp_path_factory):
    return tmp_path_factory.mktemp("private")


def test_disabled_by_default(workspace, monkeypatch, out):
    assert match_source.capture_dir() is None
    run(workspace, monkeypatch, group_page(*ROWS))
    assert list(out.iterdir()) == []


def test_keeps_every_raw_row_including_undated_and_unscored(workspace, monkeypatch, out):
    run(workspace, monkeypatch, group_page(*ROWS), out)
    snap, = snapshots(out)
    assert (snap["version"], snap["status"], snap["city"]) == (1, "complete", "ankara")
    competition, = snap["competitions"]
    assert competition["league_code"] == "GKSL" and competition["competition_id"] == "7"
    assert competition["title"] == "Genç Kızlar Süper Lig A Grubu" and competition["group"] == "A Grubu"
    assert competition["season"] == {"assumed": "2026-2027", "from_dates": ["2026-2027"]}
    assert competition["status"] == "read"
    assert competition["rows"] == [list(r) for r in ROWS]


@pytest.mark.parametrize("page", [group_page(*ROWS), group_page(), "", "1|updatePanel|p|<div>bozuk</div>|"],
                         ids=["rows", "empty-table", "no-reply", "broken-reply"])
def test_capture_changes_no_output_byte_result_or_request(workspace, monkeypatch, out, page):
    class Frozen(scraper.datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 12, 26, 12, 0, tzinfo=tz)

    monkeypatch.setattr(scraper, "datetime", Frozen)
    monkeypatch.setattr(source_snapshot, "datetime", Frozen)
    seen = []
    for name, directory in (("off", None), ("on", out)):
        base = workspace / name
        (base / "data" / "cities").mkdir(parents=True)
        (base / "data" / "cities" / "ankara.json").write_text('{"standings": {}, "matches": []}', encoding="utf-8")
        for attribute, path in (("BASE_DIR", base), ("CITIES_DIR", base / "data" / "cities"),
                                ("FIXTURES_JSON", base / "data" / "fixtures.json")):
            monkeypatch.setattr(scraper, attribute, path)
        if directory:
            monkeypatch.setenv("VOLLEY_CAPTURE_DIR", str(directory))
        requests = site(monkeypatch, page)
        result = scraper.scrape_single_city(dict(ANKARA))
        files = {p.relative_to(base).as_posix(): p.read_bytes() for p in base.rglob("*") if p.is_file()}
        seen.append((files, result, requests))
    assert seen[0] == seen[1]
    if page == group_page(*ROWS):  # the city really was rewritten, so the bytes mean something
        assert b"EV 0" in seen[0][0]["data/cities/ankara.json"].upper()
    assert snapshots(out)


@pytest.mark.parametrize("page,status", [
    ("", "no_table"),
    ("1|updatePanel|p|<div>bozuk</div>|", "no_table"),
    (group_page(row("1", "05.10.2026", "EV", "DEP", cells=3)), "malformed"),
])
def test_missing_or_malformed_table_is_partial(workspace, monkeypatch, out, page, status):
    run(workspace, monkeypatch, page, out)
    snap, = snapshots(out)
    assert snap["status"] == "partial" and snap["competitions"][0]["status"] == status


def test_failed_request_is_partial(workspace, monkeypatch, out):
    monkeypatch.setenv("VOLLEY_CAPTURE_DIR", str(out))
    site(monkeypatch, "")
    def timeout(url):
        raise TimeoutError
    monkeypatch.setattr(scraper.httpx, "Client", lambda **kw: type("C", (), {"get": staticmethod(timeout)})())
    scraper.scrape_single_city(dict(ANKARA))
    snap, = snapshots(out)
    assert snap["status"] == "partial" and snap["competitions"] == []


def test_replay_is_deterministic_and_history_is_chained(workspace, monkeypatch, out):
    run(workspace, monkeypatch, group_page(*ROWS), out)
    first, = (out / "ankara").glob("*.json")
    bytes_before = first.read_bytes()
    run(workspace, monkeypatch, group_page(*ROWS), out)
    assert first.read_bytes() == bytes_before and len(snapshots(out)) == 1
    run(workspace, monkeypatch, group_page(ROWS[0]), out)
    one, two, three = index(out)
    assert one["sha256"] == two["sha256"] != three["sha256"]
    assert (one["duplicate"], two["duplicate"], three["duplicate"]) == (False, True, False)
    assert match_source.verify(out) == []
    first.write_bytes(bytes_before.replace(b"DEP 0", b"DEP 9"))
    assert match_source.verify(out)


def test_output_inside_a_git_tree_or_relative_is_refused(workspace, monkeypatch, out):
    (out / ".git").mkdir()
    for value in (str(out), str(out / "sub"), "captures", str(Path(match_source.__file__).parent.parent / "captures")):
        monkeypatch.setenv("VOLLEY_CAPTURE_DIR", value)
        assert match_source.capture_dir() is None, value
    run(workspace, monkeypatch, group_page(*ROWS), out / "sub")
    assert not (out / "sub").exists()


def test_no_page_state_or_secrets_are_stored(workspace, monkeypatch, out):
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "s3cret-key")
    page = group_page(*ROWS) + "|hiddenField|__VIEWSTATE|viewstate-blob|"
    run(workspace, monkeypatch, page, out)
    text = "".join(p.read_text(encoding="utf-8") for p in (out / "ankara").iterdir())
    assert "viewstate-blob" not in text and "s3cret-key" not in text


def test_record_of_an_interrupted_scrape_is_partial(workspace, monkeypatch, out):
    def interrupted(*args, **kwargs):
        raise RuntimeError("interrupted")

    monkeypatch.setattr(scraper, "is_club_competition", interrupted)
    with pytest.raises(RuntimeError):
        run(workspace, monkeypatch, group_page(*ROWS), out)
    snap, = snapshots(out)
    assert snap["status"] == "partial"


# --- coverage -------------------------------------------------------------------

def test_league_reply_without_its_list_is_partial(workspace, monkeypatch, out):
    monkeypatch.setenv("VOLLEY_CAPTURE_DIR", str(out))
    (workspace / "data" / "cities" / "ankara.json").write_text(json.dumps(previous_snapshot(1)), encoding="utf-8")
    site(monkeypatch, "", league_reply="1|updatePanel|p|<div>bakımda</div>|")
    scraper.scrape_single_city(dict(ANKARA))
    snap, = snapshots(out)
    assert snap["status"] == "partial" and {entry["listed"] for entry in snap["leagues"]} == {False}


def test_table_cut_off_after_a_whole_row_is_partial(workspace, monkeypatch, out):
    cut = group_page(*ROWS).replace("</table>|", "|")
    run(workspace, monkeypatch, cut, out)
    snap, = snapshots(out)
    assert snap["status"] == "partial" and snap["competitions"][0]["status"] == "malformed"


# --- confinement and explicit failures -------------------------------------------

def link_directory(target, link):
    try:
        if os.name == "nt":
            import _winapi
            _winapi.CreateJunction(str(target), str(link))
        else:
            os.symlink(target, link, target_is_directory=True)
    except OSError as ex:
        pytest.skip(f"links unavailable: {ex}")


@pytest.fixture
def repository(tmp_path_factory):
    path = tmp_path_factory.mktemp("repository")
    (path / ".git").mkdir()
    (path / "data").mkdir()
    (path / "data" / "published.json").write_text("keep", encoding="utf-8")
    return path


def untouched(repository):
    return {p.name: p.read_text(encoding="utf-8") for p in (repository / "data").iterdir()} == {"published.json": "keep"}


def test_folder_linked_into_a_repository_is_refused(monkeypatch, out, repository):
    link_directory(repository / "data", out / "root-link")
    monkeypatch.setenv("VOLLEY_CAPTURE_DIR", str(out / "root-link"))
    assert match_source.capture_dir() is None


def test_city_folder_linked_elsewhere_is_refused(workspace, monkeypatch, out, repository, caplog):
    link_directory(repository / "data", out / "ankara")
    run(workspace, monkeypatch, group_page(*ROWS), out)
    assert untouched(repository)
    assert "ham kayıt yazılamadı" in caplog.text


@pytest.mark.parametrize("kind", ["hardlink", "symlink"])
def test_linked_index_file_is_not_written(workspace, monkeypatch, out, repository, caplog, kind):
    (out / "ankara").mkdir()
    target = repository / "data" / "published.json"
    try:
        (os.link if kind == "hardlink" else os.symlink)(target, out / "ankara" / "index.jsonl")
    except OSError as ex:
        pytest.skip(f"links unavailable: {ex}")
    run(workspace, monkeypatch, group_page(*ROWS), out)
    assert untouched(repository)
    assert "ham kayıt yazılamadı" in caplog.text


@pytest.mark.parametrize("city", ["..", "../x", "a\\b", "", "unknown city"])
def test_city_name_cannot_leave_the_folder(monkeypatch, out, city):
    monkeypatch.setenv("VOLLEY_CAPTURE_DIR", str(out / "store"))
    capture = match_source.start(city, "2026-08-01")
    if capture:
        capture.save()
    assert not (out / "store").exists() or list((out / "store").iterdir()) == []
    assert [p.name for p in out.iterdir() if p.name != "store"] == []


def test_setup_and_write_errors_are_logged_and_leave_the_scrape_alone(workspace, monkeypatch, out, caplog):
    blocker = out / "file"
    blocker.write_text("x")
    files = run(workspace, monkeypatch, group_page(*ROWS), blocker)
    assert "data/cities/ankara.json" in files and "ham kayıt yazılamadı" in caplog.text
    monkeypatch.setattr(match_source, "capture_dir", lambda: 1 / 0)
    assert match_source.start("ankara", "2026-08-01") is None
    assert "ham kayıt başlatılamadı" in caplog.text


def test_verify_reports_missing_history_unindexed_and_leftover_files(workspace, monkeypatch, out):
    assert match_source.verify(out) and match_source.verify(out / "nowhere")
    run(workspace, monkeypatch, group_page(*ROWS), out)
    assert match_source.verify(out) == []
    index = out / "ankara" / "index.jsonl"
    kept = index.read_bytes()
    index.unlink()
    assert match_source.verify(out)
    index.write_bytes(kept)
    (out / "ankara" / "leftover.tmp").write_text("x")
    assert match_source.verify(out)
