"""Private raw-row capture of what TVF sent, before any filtering or name mapping.

Off unless VOLLEY_CAPTURE_DIR names an absolute folder outside every
Git tree. It writes only there, never raises into the scraper and nothing reads it back.
See docs/RAW_CAPTURE.md.

    <dir>/<city>/<sha256>.json   one immutable snapshot per distinct content
    <dir>/<city>/index.jsonl     one line per run: time, sha256, hash chain
"""
import hashlib
import json
import logging
import os
import re
from datetime import datetime
from pathlib import Path

def _season(iso_date: str) -> str:
    """A season starts on 1 August."""
    year, month = int(iso_date[:4]), int(iso_date[5:7])
    start = year if month >= 8 else year - 1
    return f"{start}-{start + 1}"


# --- raw capture --------------------------------------------------------------

CAPTURE_VERSION = 1
COLUMNS = ("match_no", "date", "time", "hall", "home", "home_sets", "away_sets", "away", "set_scores")
MATCH_TABLE = "icerik_gvmusabakaliste"
logger = logging.getLogger(__name__)


def capture_dir():
    value = os.environ.get("VOLLEY_CAPTURE_DIR", "").strip()
    if not value:
        return None
    path = Path(value)
    if path.is_absolute():
        path = path.resolve()
        if not any((parent / ".git").exists() for parent in (path, *path.parents)):
            return path
    logger.warning("VOLLEY_CAPTURE_DIR yok sayıldı: Git deposu dışında mutlak bir klasör olmalı")
    return None


def _canonical(value) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_table(response_text: str):
    """(status, rows): every data row's cell texts as TVF sent them."""
    from bs4 import BeautifulSoup

    tokens = response_text.split("|")
    for i, token in enumerate(tokens):
        if token != "updatePanel" or i + 2 >= len(tokens):
            continue
        table = BeautifulSoup(tokens[i + 2], "html.parser").find("table", id=MATCH_TABLE)
        if table is None:
            continue
        rows = [[td.get_text().strip() for td in tr.find_all("td")] for tr in table.find_all("tr")[1:]]
        closed = "</table>" in tokens[i + 2].split(MATCH_TABLE, 1)[1]  # kesilmiş yanıt tam sayılmaz
        return ("read" if closed and all(len(r) >= 8 for r in rows) else "malformed"), rows
    return "no_table", []


def start(city, season_cutoff):
    """A Capture when the folder is set and usable, else None."""
    try:
        directory = capture_dir()
        if not directory:
            return None
        if not re.fullmatch(r"[a-z0-9_-]+", city or ""):
            raise ValueError(f"geçersiz il adı {city!r}")
        return Capture(directory, city, _season(season_cutoff))
    except Exception as ex:
        logger.warning(f"ham kayıt başlatılamadı: {ex}")
        return None


def _refuse_link(path: Path):
    """A linked file would let a write here change a file somewhere else."""
    if path.is_symlink() or (path.exists() and path.stat().st_nlink > 1):
        raise OSError(f"bağlantılı dosyaya yazılmaz: {path}")


class Capture:
    """What one city's scrape saw. Every method swallows its own errors."""

    def __init__(self, directory: Path, city: str, season: str):
        self.directory, self.city, self.season = directory, city, season
        self.leagues, self.competitions = [], []
        self.finished = self.broken = False

    def _safe(self, action, failure="ham satır kaydı alınamadı"):
        try:
            return action()
        except Exception as ex:
            self.broken = True
            logger.warning(f"{self.city}: {failure}: {ex}")

    def league(self, code, competitions, response_text):
        def note():
            listed = re.search(r'id="icerik_ddlSyarismaadi".*?</select>', response_text, re.S) is not None
            self.leagues.append({"code": code, "competitions": len(competitions), "listed": listed})
        self._safe(note)

    def competition(self, league_code, competition_id, title):
        """A competition the scraper saw. It stays `skipped` unless page() or request() follows."""
        entry = {"league_code": league_code, "competition_id": competition_id, "title": title,
                 "group": None, "status": "skipped_by_rule", "rows": []}
        self.competitions.append(entry)
        return entry

    def request(self, entry, group):
        entry.update(group=group, status="not_read")

    def page(self, entry, response_text):
        def read():
            entry["status"], entry["rows"] = read_table(response_text)
        self._safe(read)

    def payload(self) -> dict:
        for entry in self.competitions:
            seasons = set()
            for row in entry["rows"]:
                found = re.fullmatch(r"(\d{1,2})\.(\d{1,2})\.(\d{4})", row[1] if len(row) > 1 else "")
                if found:
                    seasons.add(_season(f"{found[3]}-{int(found[2]):02d}-{int(found[1]):02d}"))
            entry["season"] = {"assumed": self.season, "from_dates": sorted(seasons)}
        complete = (self.finished and not self.broken
                    and all(league["listed"] for league in self.leagues)
                    and all(e["status"] in ("read", "skipped_by_rule") for e in self.competitions))
        return {"version": CAPTURE_VERSION, "city": self.city, "status": "complete" if complete else "partial",
                "columns": list(COLUMNS), "leagues": self.leagues, "competitions": self.competitions}

    def save(self):
        def write():
            data = _canonical(self.payload())
            sha = _sha(data)
            folder = self.directory / self.city
            folder.mkdir(parents=True, exist_ok=True)
            # Klasör sonradan bir bağlantıyla başka yere (ör. depoya) yönlendirilmiş olabilir
            real = folder.resolve()
            if real != folder or any((parent / ".git").exists() for parent in (real, *real.parents)):
                raise OSError(f"kayıt klasörü başka bir yeri gösteriyor: {real}")
            snapshot = folder / f"{sha}.json"
            index = folder / "index.jsonl"
            _refuse_link(snapshot)
            _refuse_link(index)
            duplicate = snapshot.exists()
            if not duplicate:
                temporary = folder / f"{sha}.{os.getpid()}.tmp"
                with open(temporary, "xb") as handle:  # var olan bir dosyanın üzerine yazmaz
                    handle.write(data)
                os.replace(temporary, snapshot)
            lines = index.read_text(encoding="utf-8").splitlines() if index.exists() else []
            chain = _sha(((json.loads(lines[-1])["chain"] if lines else "") + sha).encode())
            line = {"fetched_at": datetime.now().astimezone().isoformat(), "sha256": sha,
                    "status": json.loads(data)["status"], "duplicate": duplicate, "chain": chain}
            with open(index, "a", encoding="utf-8") as handle:
                handle.write(json.dumps(line) + "\n")
        self._safe(write, "ham kayıt yazılamadı")


def verify(directory) -> list:
    """Changed, missing or unindexed files and breaks in each city's history chain. [] means intact."""
    folders = sorted(p for p in Path(directory).glob("*") if p.is_dir())
    if not folders:
        return ["no history found"]
    problems = []
    for folder in folders:
        chain, listed = "", set()
        try:
            for number, text in enumerate((folder / "index.jsonl").read_text(encoding="utf-8").splitlines(), 1):
                line = json.loads(text)
                chain = _sha((chain + line["sha256"]).encode())
                if chain != line["chain"]:
                    problems.append(f"{folder.name}: chain broken at line {number}")
                    break
                listed.add(f"{line['sha256']}.json")
                if _sha((folder / f"{line['sha256']}.json").read_bytes()) != line["sha256"]:
                    problems.append(f"{folder.name}: snapshot {line['sha256'][:12]} changed")
        except (OSError, ValueError, KeyError) as ex:
            problems.append(f"{folder.name}: {ex}")
        problems += [f"{folder.name}: unindexed file {p.name}" for p in sorted(folder.iterdir())
                     if p.name != "index.jsonl" and p.name not in listed]
    return list(dict.fromkeys(problems))
