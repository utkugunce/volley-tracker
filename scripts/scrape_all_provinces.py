"""
scripts/scrape_all_provinces.py
Türkiye Voleybol Federasyonu (TVF) 81 İl Temsilciliği Canlı Tarama ve Veri Motoru.
Terminalde gerçek zamanlı görsel ilerleme çubuğu (Progress Bar) gösterir.
"""

import os
import sys
import re
import json
import html
import time
import logging
from pathlib import Path
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed

logger = logging.getLogger("ScraperSync")

BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))
from scripts.source_snapshot import write_source_snapshot, record_scan_status
from scripts.atomic_write import atomic_write_json
from scripts.snapshot_guard import review_snapshot
from scripts import match_source

# Çıkış kodları (2, argparse kullanım hatasına ayrılmıştır)
EXIT_SUCCESS = 0
EXIT_FAILURE = 1
EXIT_PARTIAL = 3
EXIT_SKIPPED = 4

# Eğer mevcut ortamda httpx yoksa ve .venv mevcutsa otomatik .venv python ile çalıştır
try:
    import httpx
    from bs4 import BeautifulSoup
except ImportError:
    venv_py = BASE_DIR / ".venv" / ("Scripts" if sys.platform == "win32" else "bin") / ("python.exe" if sys.platform == "win32" else "python")
    if venv_py.exists():
        import subprocess
        sys.exit(subprocess.call([str(venv_py)] + sys.argv))
    raise
DATA_DIR = BASE_DIR / "data"
CITIES_DIR = DATA_DIR / "cities"
CITIES_INDEX_JSON = DATA_DIR / "cities.json"
FIXTURES_JSON = DATA_DIR / "fixtures.json"

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

CITIES_DIR.mkdir(parents=True, exist_ok=True)

# İstanbul için test edilmiş parser
sys.path.append(str(BASE_DIR))
try:
    from scripts.parsers.istanbul import fetch_istanbul_live_data
except ImportError:
    fetch_istanbul_live_data = None

from scripts.data_quality import validate_city_index, print_validation_summary

# Resmi 81 İl Plaka ve İsim Tablosu
OFFICIAL_CITIES = {
    1: "Adana", 2: "Adıyaman", 3: "Afyonkarahisar", 4: "Ağrı", 5: "Amasya",
    6: "Ankara", 7: "Antalya", 8: "Artvin", 9: "Aydın", 10: "Balıkesir",
    11: "Bilecik", 12: "Bingöl", 13: "Bitlis", 14: "Bolu", 15: "Burdur",
    16: "Bursa", 17: "Çanakkale", 18: "Çankırı", 19: "Çorum", 20: "Denizli",
    21: "Diyarbakır", 22: "Edirne", 23: "Elazığ", 24: "Erzincan", 25: "Erzurum",
    26: "Eskişehir", 27: "Gaziantep", 28: "Giresun", 29: "Gümüşhane", 30: "Hakkari",
    31: "Hatay", 32: "Isparta", 33: "Mersin", 34: "İstanbul", 35: "İzmir",
    36: "Kars", 37: "Kastamonu", 38: "Kayseri", 39: "Kırklareli", 40: "Kırşehir",
    41: "Kocaeli", 42: "Konya", 43: "Kütahya", 44: "Malatya", 45: "Manisa",
    46: "Kahramanmaraş", 47: "Mardin", 48: "Muğla", 49: "Muş", 50: "Nevşehir",
    51: "Niğde", 52: "Ordu", 53: "Rize", 54: "Sakarya", 55: "Samsun",
    56: "Siirt", 57: "Sinop", 58: "Sivas", 59: "Tekirdağ", 60: "Tokat",
    61: "Trabzon", 62: "Tunceli", 63: "Şanlıurfa", 64: "Uşak", 65: "Van",
    66: "Yozgat", 67: "Zonguldak", 68: "Aksaray", 69: "Bayburt", 70: "Karaman",
    71: "Kırıkkale", 72: "Batman", 73: "Şırnak", 74: "Bartın", 75: "Ardahan",
    76: "Iğdır", 77: "Yalova", 78: "Karabük", 79: "Kilis", 80: "Osmaniye",
    81: "Düzce"
}

# Gizli / devre dışı il kalmadı; resmi olmayan ligler aşağıda anahtar kelime filtresiyle elenir
EXCLUDED_SLUGS = set()

# Resmi kulüp altyapı ligi olmayan turnuvaları (okul/kamu/kurum/büyük kadınlar/midi/küçük vb.) elemek için gizli kelimeler
EXCLUDED_TOURNAMENT_KEYWORDS = (
    "kurumlar", "kurum", "kamu spor", "kamu",
    "okul spor", "okullar", "okul",
    "imam hatip", "spor oyunları", "spor oyunlari",
    "büyük kadın", "buyuk kadin", "büyük bayan", "buyuk bayan", "büyükler", "buyukler", "büyük erkek",
    "a takım", "a takim",
    "midi", "küçük", "kucuk", "minik",
    "şirket", "sirket", "veteran", "master",
    "özel turnuva", "ozel turnuva", "özel lig", "ozel lig",
    "cumhuriyet kupa", "atatürk kupa", "ataturk kupa", "zafer kupa", "kupa",
    "üniversite", "universite", "plaj", "beach",
    "gelişim lig", "gelisim lig", "deneme", "test",
)


# TVF 2026-27: aynı küme kodları okul sporlarında da kullanılıyor.
# Yalnızca doğrulanmış yarışma numarası ve adı birlikte eşleşirse kabul et.
DEVELOPMENT_COMPETITIONS = {
    "kastamonu": {"GKGL": ("21454", "Genç Kızlar"), "YKGL": ("21453", "Yıldız Kızlar")},
    "van": {"GKGL": ("22388", "Genç Kızlar"), "YKGL": ("22393", "Yıldız Kızlar")},
    "yozgat": {
        "GKGL": ("22550", "Yozgat Altyapı Ligleri Genç Kız Müsabakaları"),
        "YKGL": ("22535", "Yozgat Altyapı Ligleri Yıldız Kız Müsabakaları"),
    },
}


def parse_standing_points(value):
    # TVF can deduct points for forfeits.
    value = value.strip().replace("−", "-")
    return int(value) if re.fullmatch(r"-?[0-9]+", value) else 0


def is_club_competition(city, code, value, title):
    if is_excluded_tournament(title):
        return False
    if code not in ("GKGL", "YKGL"):
        return True
    expected = DEVELOPMENT_COMPETITIONS.get(city, {}).get(code)
    return expected == (value.partition("*")[0], clean_str(title))


def is_excluded_tournament(text: str) -> bool:
    """Turnuva/grup adında resmi olmayan kategori veya yaş grubu kelimesi geçiyorsa True döner."""
    norm = (
        (text or "")
        .replace("İ", "i")
        .replace("I", "ı")
        .lower()
        .replace("\u0307", "")
    )
    return any(kw in norm for kw in EXCLUDED_TOURNAMENT_KEYWORDS)

# 2026-2027 sezonu başlangıç eşiği (öncesine ait maçlar eski sezon kabul edilir)
CURRENT_SEASON_CUTOFF = "2026-08-01"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "*/*",
    "X-MicrosoftAjax": "Delta=true",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"
}

def clean_str(s: str) -> str:
    if not s: return ""
    text = html.unescape(s).strip()
    return re.sub(r"\s+", " ", text)

def extract_group_name(c_text: str) -> str:
    cleaned = clean_str(c_text)
    # Tek harf veya sayısal grup etiketini parantezden çıkar (örn. "Yarın Final (F)" -> "Yarın Final F")
    cleaned = re.sub(r"\s*\(([A-Za-zÇĞİÖŞÜçğiöşü]|\d+)\)\s*$", r" \1", cleaned).strip()
    # Parantez içindeki bölge eklerini temizle (örn. "( Merkez )", "( Körfez )", "( Marmara )")
    cleaned = re.sub(r"\s*\([^)]*\)\s*$", "", cleaned).strip()
    # Sezon ve yıl ifadelerini baştan temizle (örn. "2026 - 2027 Voleybol Sezonu ...", "2026-2027 Sezonu ...")
    cleaned = re.sub(r"^\d{4}\s*[-/]\s*\d{4}(?:\s*voleybol)?(?:\s*sezonu)?\s*", "", cleaned, flags=re.I).strip()
    # İl birinciliği ve şehir adlarını baştan temizle
    cleaned = re.sub(r"^[A-Za-zÇĞİÖŞÜçğiöşü\s]+?(?:Genç|Yıldız|Küçük|Midi)\s+(?:Kızlar|Erkekler|Kadınlar)\s+", "", cleaned, flags=re.I).strip()
    # Kategori ve lig adlarını baştan temizle
    cleaned = re.sub(r"^(?:Genç|Yıldız|Küçük|Midi)\s+(?:Kızlar|Erkekler|Kadınlar)\s+(?:1\.\s*Lig(?:i)?|Süper\s*Lig(?:i)?|Ligi)?\s*", "", cleaned, flags=re.I).strip()
    cleaned = re.sub(r"^(?:Süper|1\.)\s*Lig(?:i)?\s*", "", cleaned, flags=re.I).strip()
    cleaned = re.sub(r"^(?:Genç|Yıldız|Küçük|Midi)\s+(?:Kızlar|Erkekler|Kadınlar)\s+Ligi\s*", "", cleaned, flags=re.I).strip()
    cleaned = re.sub(r"^(?:Genç|Yıldız|Küçük|Midi)\s+(?:Kızlar|Erkekler|Kadınlar)\s*", "", cleaned, flags=re.I).strip()
    cleaned = re.sub(r"^(?:Voleybol\s+)?(?:İl\s+)?Birinciliği\s*", "", cleaned, flags=re.I).strip()
    cleaned = re.sub(r"^[A-Za-zÇĞİÖŞÜçğiöşü\s]+İl\s+Birinciliği\s*", "", cleaned, flags=re.I).strip()
    cleaned = re.sub(r"^[-–—\s]+", "", cleaned).strip()
    is_ceyrek_final = (
        bool(re.search(r"[çc]eyrek\s*final|quarter[\s-]*final|[çc]\.\s*final", c_text, flags=re.I)) or
        bool(re.search(r"[çc]eyrek\s*final|quarter[\s-]*final|[çc]\.\s*final", cleaned, flags=re.I))
    )
    is_yari_final = not is_ceyrek_final and (
        bool(re.search(r"y(?:ar[ıi]n?|\.)\s*final|y-final", c_text, flags=re.I)) or
        bool(re.search(r"y(?:ar[ıi]n?|\.)\s*final|y-final", cleaned, flags=re.I))
    )
    is_final = not is_ceyrek_final and not is_yari_final and (
        bool(re.search(r"\bfinal\b", c_text, flags=re.I)) or
        bool(re.search(r"\bfinal\b", cleaned, flags=re.I))
    )
    is_klasman = bool(re.search(r"klasman", c_text, flags=re.I)) or bool(re.search(r"klasman", cleaned, flags=re.I))
    is_second_round = bool(re.search(r"(?:2\.\s*tur|2nd\s*round|ikinci\s*tur)", c_text, flags=re.I))

    if is_ceyrek_final:
        m = re.search(r"\b([A-Za-zÇĞİÖŞÜçğiöşü])\s*(?:Gr\.?|Grubu?|Gurubu)?$", cleaned, flags=re.I)
        if m:
            return f"Çeyrek Final {m.group(1).upper()} Grubu"
        m_num = re.search(r"\b(\d+)\.?\s*(?:Grup|Gr\.?)?$", cleaned, flags=re.I)
        if m_num:
            return f"Çeyrek Final {m_num.group(1)}. Grup"
        return "Çeyrek Final"

    if is_second_round and not is_yari_final and not is_final:
        m = re.search(r"\b([A-Za-zÇĞİÖŞÜçğiöşü])\s*(?:Gr\.?|Grubu?|Gurubu)?$", cleaned, flags=re.I)
        if m:
            return f"2. Tur - {m.group(1).upper()} Grubu"
        m_num = re.search(r"\b(\d+)\.?\s*(?:Grup|Gr\.?)?$", cleaned, flags=re.I)
        if m_num:
            return f"2. Tur - {m_num.group(1)}. Grup"
        return "2. Tur"

    if is_yari_final:
        m = re.search(r"\b([A-Za-zÇĞİÖŞÜçğiöşü])\s*(?:Gr\.?|Grubu?|Gurubu)?$", cleaned, flags=re.I)
        if m:
            return f"Yarı Final {m.group(1).upper()} Grubu"
        m_num = re.search(r"\b(\d+)\.?\s*(?:Grup|Gr\.?)?$", cleaned, flags=re.I)
        if m_num:
            return f"Yarı Final {m_num.group(1)}. Grup"
        return "Yarı Final Grubu"

    if is_final:
        if re.search(r"etab[ıi]", cleaned, flags=re.I):
            return "Final Etabı"
        if re.search(r"grubu?", cleaned, flags=re.I) and not re.search(r"\b[A-Za-zÇĞİÖŞÜçğiöşü]\s*Gr", cleaned, flags=re.I):
            return "Final Grubu"
        m = re.search(r"\b([A-Za-zÇĞİÖŞÜçğiöşü])\s*(?:Gr\.?|Grubu?|Gurubu)?$", cleaned, flags=re.I)
        if m:
            return f"Final {m.group(1).upper()} Grubu"
        m_num = re.search(r"\b(\d+)\.?\s*(?:Grup|Gr\.?)?$", cleaned, flags=re.I)
        if m_num:
            return f"Final {m_num.group(1)}. Grup"
        return "Final Grubu"

    if is_klasman:
        if re.search(r"etab[ıi]", cleaned, flags=re.I):
            return "Klasman Etabı"
        m = re.search(r"\b([A-Za-zÇĞİÖŞÜçğiöşü])\s*(?:Gr\.?|Grubu?|Gurubu)?$", cleaned, flags=re.I)
        if m:
            return f"Klasman {m.group(1).upper()} Grubu"
        return "Klasman Grubu"

    if re.search(r"\b([A-Za-zÇĞİÖŞÜçğiöşü])\s*(?:Gr\.?|Grubu?|Gurubu)?$", cleaned, flags=re.I):
        m = re.search(r"\b([A-Za-zÇĞİÖŞÜçğiöşü])\s*(?:Gr\.?|Grubu?|Gurubu)?$", cleaned, flags=re.I)
        cleaned = f"{m.group(1).upper()} Grubu"
    elif re.match(r"^\d+$", cleaned):
        cleaned = f"{cleaned}. Grup"
    return cleaned or "1. Grup"

def decode_html(resp: httpx.Response) -> str:
    try:
        return resp.content.decode("utf-8")
    except UnicodeDecodeError:
        try:
            return resp.content.decode("windows-1254")
        except Exception:
            return resp.text

def render_progress(current: int, total: int, plate: str, city_name: str, status_msg: str):
    percent = (current / total) * 100
    bar_width = 24
    filled = int(bar_width * current // total)
    bar = "█" * filled + "░" * (bar_width - filled)
    plate_str = f"[{int(plate):02d}]" if plate and plate.isdigit() else "[--]"
    
    line = f"[{current:2d}/{total}] [{bar}] {percent:5.1f}% | {plate_str} {city_name:<14} : {status_msg}"
    
    if sys.stdout.isatty():
        sys.stdout.write(f"\r{line}")
        sys.stdout.flush()
    else:
        print(line)
        sys.stdout.flush()

def build_volleybox_name_resolver():
    mappings_file = DATA_DIR / "volleybox-mappings.json"
    if not mappings_file.exists():
        return lambda name, cat="", city="": name
    try:
        with open(mappings_file, "r", encoding="utf-8") as f:
            d = json.load(f)
        mappings = d.get("mappings", [])
    except Exception:
        return lambda name, cat="", city="": name

    def norm(s):
        if not s: return ""
        s = str(s).strip()
        s = re.sub(r"^\s*[\(\[]\s*h\s*[\)\]]\s*[-–—]?\s*", "", s, flags=re.IGNORECASE).strip()
        s = s.replace("İ", "i").replace("I", "i").replace("ı", "i").lower().replace("\u0307", "")
        s = s.replace("ğ", "g").replace("ü", "u").replace("ş", "s").replace("ö", "o").replace("ç", "c")
        s = s.replace("belediye spor", "belediyespor").replace("b.sehir", "buyuksehir").replace("bld.", "belediye")
        return s

    def extract_age(cat):
        c = norm(cat)
        if "genc" in c or "u18" in c: return "u18"
        if "yildiz" in c or "u16" in c or "yk" in c: return "u16"
        if "kadinlar" in c or "sultanlar" in c or "a takim" in c: return "senior"
        return ""

    lookup_exact = {}
    lookup_age_city = {}
    lookup_cat = {}
    lookup_age = {}
    lookup_city = {}
    lookup_general = {}

    for m in mappings:
        matched_as = m.get("matched_as")
        if not matched_as:
            continue
        names = [m.get("internal_name"), *(m.get("aliases") or []), *(m.get("synonyms") or [])]
        city = norm(m.get("city") or m.get("city_slug"))
        cat = norm(m.get("internal_category"))
        age = extract_age(m.get("internal_category") or m.get("age_category"))

        for n in names:
            if not n: continue
            nn = norm(n)
            if city and cat: lookup_exact[(nn, cat, city)] = matched_as
            if city and age: lookup_age_city[(nn, age, city)] = matched_as
            if city: lookup_city[(nn, city)] = (matched_as, age)
            if not city:
                if cat: lookup_cat[(nn, cat)] = matched_as
                if age: lookup_age[(nn, age)] = matched_as
                if nn not in lookup_general: lookup_general[nn] = matched_as

    def resolve(team_name, category="", city=""):
        if not team_name: return team_name
        nn = norm(team_name)
        c = norm(category)
        ct = norm(city)
        age = extract_age(category)

        if ct and c and (nn, c, ct) in lookup_exact: return lookup_exact[(nn, c, ct)]
        if ct and age and (nn, age, ct) in lookup_age_city: return lookup_age_city[(nn, age, ct)]
        if c and (nn, c) in lookup_cat: return lookup_cat[(nn, c)]
        if age and (nn, age) in lookup_age: return lookup_age[(nn, age)]
        if ct and (nn, ct) in lookup_city:
            cand, cand_meta_age = lookup_city[(nn, ct)]
            cand_age = cand_meta_age or extract_age(cand)
            if not age or not cand_age or age == cand_age:
                return cand

        if nn in lookup_general:
            cand = lookup_general[nn]
            cand_age = extract_age(cand)
            if not age or not cand_age or age == cand_age:
                return cand
        return team_name

    return resolve

RESOLVE_TEAM_NAME = build_volleybox_name_resolver()

def _normalize_txt(s: str) -> str:
    if not s:
        return ""
    return (
        str(s)
        .strip()
        .replace("İ", "i")
        .replace("I", "i")
        .replace("ı", "i")
        .lower()
        .replace("\u0307", "")
        .replace("ğ", "g")
        .replace("ü", "u")
        .replace("ş", "s")
        .replace("ö", "o")
        .replace("ç", "c")
    )

def is_withdrawn_team(team: str, city: str = "", category: str = "", group: str = "") -> bool:
    if not team:
        return False
    t_clean = _normalize_txt(team)
    c_clean = _normalize_txt(city)
    g_clean = _normalize_txt(f"{category} {group}")

    if "cekildi" in t_clean:
        return True

    # Çanakkale U16 (Yıldız): UVM Akademi
    if "canakkale" in c_clean and "uvm" in t_clean:
        return True

    # Eskişehir U16 (Yıldız): Meryem Boz - B
    if "eskisehir" in c_clean and "meryem boz" in t_clean and bool(re.search(r"[\(\s\-]b([\s\)]|$)", t_clean)):
        return True

    # İstanbul 4. Bölge: Başakşehir Belediye / Başakşehir Bld
    if "istanbul" in c_clean and "basaksehir" in t_clean and ("belediye" in t_clean or "bld" in t_clean) and "4. bolge" in g_clean:
        return True

    # Ankara U18 (Genç) Süper Lig: Hakan Akışık
    if "ankara" in c_clean and "akisik" in t_clean and "genc kizlar super" in g_clean:
        return True

    # Afyon U16 (Yıldız): İstek Afyon Spor Kulubü
    if ("afyon" in c_clean or "afyonkarahisar" in c_clean) and "istek" in t_clean and ("yildiz" in g_clean or "u16" in g_clean or "yk" in g_clean):
        return True

    # Malatya U18: Gençlik Spor Kulübü (A ve B dışındaki tekil takım)
    if "malatya" in c_clean and (
        re.fullmatch(r"genclik\s*spor\s*kulubu", t_clean)
        or "kirsehir genclik" in t_clean
    ):
        return True

    return False

_HALL_MAPPINGS_CACHE = None


def apply_volleybox_halls(matches: list, halls_set: set, city_name: str = ""):
    """Maçlardaki salon isimlerini data/hall-mappings.json üzerinden Volleybox salon adlarıyla günceller."""
    global _HALL_MAPPINGS_CACHE
    if _HALL_MAPPINGS_CACHE is None:
        hm_path = DATA_DIR / "hall-mappings.json"
        if hm_path.exists():
            try:
                _HALL_MAPPINGS_CACHE = json.loads(hm_path.read_text(encoding="utf-8"))
            except Exception:
                _HALL_MAPPINGS_CACHE = {}
        else:
            _HALL_MAPPINGS_CACHE = {}

    if not _HALL_MAPPINGS_CACHE:
        return

    def _norm_hall(val: str) -> str:
        s = (
            (val or "")
            .strip()
            .replace("İ", "i")
            .replace("I", "ı")
            .lower()
            .replace("\u0307", "")
            .replace("ı", "i")
            .replace("ğ", "g")
            .replace("ü", "u")
            .replace("ş", "s")
            .replace("ö", "o")
            .replace("ç", "c")
            .replace(".", "")
        )
        return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", s)).strip()

    new_halls = set()
    for m in matches:
        raw = (m.get("hall") or "").strip()
        if not raw or raw == "TBD":
            continue
        c_norm = _norm_hall(m.get("city") or city_name)
        h_norm = _norm_hall(raw)
        mapped = _HALL_MAPPINGS_CACHE.get(f"{c_norm}::{h_norm}")
        if mapped:
            m["hall"] = mapped
            new_halls.add(mapped)
        else:
            new_halls.add(raw)
    if new_halls:
        halls_set.clear()
        halls_set.update(new_halls)


def _build_standings_from_matches(matches: list, base_forfeit_points: dict | None = None) -> list:
    """Verilen maç listesinden TVF puan durumu tablosu üretir."""
    stats: dict = {}
    for m in matches:
        for team_key in ("home_team", "away_team"):
            t = m.get(team_key)
            if t and t not in stats:
                stats[t] = {"team": t, "played": 0, "won": 0, "lost": 0, "points": 0, "sets_won": 0, "sets_lost": 0, "form": []}
        score = str(m.get("score") or "")
        parts = re.match(r"^\s*(\d+)\s*[-:]\s*(\d+)\s*$", score)
        if not parts:
            continue
        hs, as_ = int(parts.group(1)), int(parts.group(2))
        home, away = m.get("home_team"), m.get("away_team")
        if not home or not away:
            continue
        stats[home]["played"] += 1
        stats[away]["played"] += 1
        stats[home]["sets_won"] += hs
        stats[home]["sets_lost"] += as_
        stats[away]["sets_won"] += as_
        stats[away]["sets_lost"] += hs
        if hs > as_:
            stats[home]["won"] += 1
            stats[away]["lost"] += 1
            stats[home]["points"] += 3 if as_ < 2 else 2
            stats[away]["points"] += 0 if as_ < 2 else 1
            if m.get("forfeit") and base_forfeit_points and away in base_forfeit_points:
                stats[away]["points"] = base_forfeit_points[away]
        elif as_ > hs:
            stats[away]["won"] += 1
            stats[home]["lost"] += 1
            stats[away]["points"] += 3 if hs < 2 else 2
            stats[home]["points"] += 0 if hs < 2 else 1
            if m.get("forfeit") and base_forfeit_points and home in base_forfeit_points:
                stats[home]["points"] = base_forfeit_points[home]
    rows = sorted(
        stats.values(),
        key=lambda r: (
            -r["points"],
            -r["won"],
            -(r["sets_won"] / max(1, r["sets_lost"])),
            -r["sets_won"],
            r["team"],
        ),
    )
    for idx, r in enumerate(rows, 1):
        r["rank"] = idx
    return rows


def split_hatay_quarter_and_final(matches: list, standings: dict):
    """Hatay il temsilciliğinin aynı 'Çeyrek Final' grubu altına girdiği
    eleme maçlarını Volleybox'taki gerçek turlarına ayırır:
    07-08.12 -> 2. Tur, 10-13.12 -> Çeyrek Final, 19.12 -> Yarı Final,
    26.12 14:00 -> 3.lük Maçı, 26.12 15:30 -> Final."""
    cat = "Genç Kızlar Süper Lig"
    qf_key = f"{cat} - Çeyrek Final"
    final_key = f"{cat} - Final Grubu"
    changed = False
    for m in matches:
        if m.get("category") != cat or m.get("group") not in ("Çeyrek Final", "Final Grubu"):
            continue
        d = m.get("date") or ""
        t = m.get("time") or ""
        if d in ("2026-12-07", "2026-12-08"):
            m["group"] = "2. Tur"
            changed = True
        elif "2026-12-10" <= d <= "2026-12-18":
            m["group"] = "Çeyrek Final"
            changed = True
        elif d == "2026-12-19":
            m["group"] = "Yarı Final"
            changed = True
        elif d >= "2026-12-26":
            if t == "14:00" or "Defne Lider" in (m.get("home_team") or "") or "Hatay Yıldızlar" in (m.get("away_team") or ""):
                m["group"] = "3.lük Maçı"
                m["is_third_place"] = True
            else:
                m["group"] = "Final"
            changed = True
    if changed:
        standings.pop(qf_key, None)
        standings.pop(final_key, None)


def split_diyarbakir_u16_playoffs(matches: list, standings: dict):
    """Diyarbakır il temsilciliğinin 'Yıldız Final Grubu' altına girdiği
    16.12 Yarı Final ile 18.12 3.lük Maçı ve Final maçlarını ayırır."""
    cat = "Yıldız Kızlar 1. Ligi"
    sf_matches = []
    losers: set = set()
    winners: set = set()
    for m in matches:
        if m.get("category") == cat and m.get("group") == "Final Grubu":
            if (m.get("date") or "") == "2026-12-16":
                m["group"] = "Yarı Final"
                sf_matches.append(m)
                score = str(m.get("score") or "")
                parts = re.match(r"^\s*(\d+)\s*[-:]\s*(\d+)\s*$", score)
                if parts:
                    hs, as_ = int(parts.group(1)), int(parts.group(2))
                    if hs > as_:
                        winners.add(m.get("home_team"))
                        losers.add(m.get("away_team"))
                    elif as_ > hs:
                        winners.add(m.get("away_team"))
                        losers.add(m.get("home_team"))
    if not sf_matches:
        return
    for m in matches:
        if m.get("category") == cat and m.get("group") == "Final Grubu" and (m.get("date") or "") >= "2026-12-18":
            teams = {m.get("home_team"), m.get("away_team")}
            if losers and teams <= losers:
                m["group"] = "3.lük Maçı"
                m["is_third_place"] = True
            elif winners and teams <= winners:
                m["group"] = "Final"
            elif (m.get("time") or "") == "18:00":
                m["group"] = "3.lük Maçı"
                m["is_third_place"] = True
            else:
                m["group"] = "Final"
    old_key = f"{cat} - Final Grubu"
    if old_key in standings:
        standings[f"{cat} - Yarı Final"] = standings.pop(old_key)


def apply_volleybox_names(matches: list, standings: dict, city_name: str = ""):
    """Tüm maç ve puan durumu takımlarını Volleybox'taki resmi adıyla günceller.
    Aynı puan durumu grubunda mükerrer takım isimleri tespit edilirse ve takımların
    istatistikleri veya ham isimleri farklı takımlar olduğunu gösteriyorsa (played > 0,
    farklı istatistikler veya farklı ham isimler), uyarı loglar ve otomatik olarak
    ' - A', ' - B' sonekleriyle ayrıştırır (disambiguation)."""
    
    def _norm(s: str) -> str:
        if not s:
            return ""
        s = (
            str(s)
            .strip()
            .replace("İ", "i")
            .replace("I", "i")
            .replace("ı", "i")
            .lower()
            .replace("\u0307", "")
            .replace("ğ", "g")
            .replace("ü", "u")
            .replace("ş", "s")
            .replace("ö", "o")
            .replace("ç", "c")
        )
        return s.replace("belediye spor", "belediyespor").replace("b.sehir", "buyuksehir").replace("bld.", "belediye")

    def _get_group_override(raw_team: str, group_str: str, city: str):
        rt = _norm(raw_team)
        gs = _norm(group_str)
        ct = _norm(city)
        # İzmir Genç Kızlar Süper Lig (U18) -> Karşıyaka normal A takımıdır
        if ("izmir" in ct or not ct) and ("genc" in gs or "u18" in gs or "gk" in gs) and "super" in gs:
            if "karsiyaka" in rt:
                return "Karşıyaka SK U18"
        # İzmir Genç Kızlar 1. Ligi (U18) -> Arkas Spor B U18 ve Volkan Güç B U18
        if ("izmir" in ct or not ct) and ("1. lig" in gs or "1.lig" in gs or "1. ligi" in gs) and ("genc" in gs or "u18" in gs or "gk" in gs):
            if "volkan" in rt:
                return "Volkan Güç B U18"
            if "arkas" in rt:
                return "Arkas Spor B U18"
        # İzmir Yıldız Kızlar Süper Lig (U16) -> Karşıyaka U16 (Endo Karşıyaka değil)
        if ("izmir" in ct or not ct) and ("yildiz" in gs or "u16" in gs or "yk" in gs):
            if "karsiyaka" in rt and not any(x in rt for x in ["alfa", "gonen"]):
                return "Karşıyaka U16"
        # Ankara Genç Kızlar 1. Ligi & Süper Lig (U18) -> A/B takım ve grup ayrımı
        if ("ankara" in ct or not ct) and ("genc" in gs or "u18" in gs or "gk" in gs):
            is_ank_1l = "1. lig" in gs or "1.lig" in gs or "1. ligi" in gs
            is_ank_sl = "super" in gs
            has_grp = lambda n: bool(re.search(rf"(?:^|\s|-){n}\.\s*grup\b", gs))
            if is_ank_1l:
                if "eryaman" in rt and not any(x in rt for x in ["yildiz", "guclu", "gucu"]):
                    return "Eryaman Gelişim SK - B U18"
                if "ahmet hamdi" in rt and has_grp(13):
                    return "Ahmet Hamdi Tanpınar Ortaokulu SK II U18"
                if "anadolu birlik" in rt:
                    return "Anadolu Birlik Spor Kulübü - B U18"
                if "baskent ada" in rt:
                    if has_grp(8):
                        return "Başkent Ada Spor - B U18"
                    if has_grp(1):
                        return "Başkent Ada Spor U18"
                if "baskent arma" in rt:
                    return "Başkent Arma Spor - B U18"
                if "baskent zirve" in rt:
                    if has_grp(13):
                        return "Başkent Zirve Spor Kulübü - B U18"
                    if has_grp(4):
                        return "Başkent Zirve Spor Kulübü U18"
                if "cankayagucu" in rt and "ankara" not in rt:
                    if has_grp(5):
                        return "Başkent Çankayagücü - B U18"
                    if has_grp(9):
                        return "Başkent Çankayagücü U18"
                if "kayra cansin" in rt:
                    if has_grp(13):
                        return "Kayra Cansın Batı Kartalları SK - B U18"
                    if has_grp(8):
                        return "Kayra Cansın Batı Kartalları SK U18"
                if "yedidag" in rt:
                    return "Yedidağ Spor Kulübü - B U18"
                if "caba" in rt:
                    return "Çaba Spor Kulübü - B U18"
            if is_ank_sl:
                if "ahmet hamdi" in rt:
                    return "Ahmet Hamdi Tanpınar Ortaokulu SK U18"
                if "anadolu birlik" in rt:
                    return "Anadolu Birlik Spor Kulübü U18"
                if "baskent arma" in rt:
                    return "Başkent Arma Spor U18"
                if "yedidag" in rt:
                    return "Yedidağ Spor Kulübü U18"
                if "caba" in rt:
                    return "Çaba Spor Kulübü U18"
        # Ankara Yıldız Kızlar Süper Lig -> PTT Spor U16 (PTT Spor II değil)
        if ("ankara" in ct or not ct) and ("yildiz" in gs or "u16" in gs or "yk" in gs):
            if "ptt" in rt:
                return "PTT Spor U16"
        # Denizli Genç Kızlar Süper Lig (U18)
        if ("denizli" in ct or not ct) and ("genc" in gs or "u18" in gs or "gk" in gs):
            if "civril" in rt:
                return "Yeşil Çivril Belediyespor U18"
            if "buyuksehir" in rt or "belediye" in rt:
                return "Denizli Büyükşehir Belediyespor U18"
            if "pars" in rt:
                return "Denizli Anadolu Pars GSK U18"
            if "damla" in rt:
                return "Denizli Damlaspor Kulübü U18"
            if "hierapolis" in rt:
                return "Hierapolis Spor Kulübü U18"
            if "merkez akademi" in rt:
                return "Denizli Merkez Akademi Spor Kulübü U18"
            if "tutku" in rt:
                return "Denizli Tutku GSK U18"
            if "aile" in rt:
                return "Denizli Aile ve Sosyal Hizmetler Spor Kulübü U18"
            if "honaz" in rt or "adil akan" in rt:
                return "Honaz Adil Akan Ortaokulu SK U18"
        # Ankara Yıldız Kızlar Süper Lig 4. Grup -> İlbank - B U16
        if ("ankara" in ct or not ct) and ("4" in gs) and ("gen" not in gs):
            if "lbank" in rt:
                return "İlbank - B U16"
        # Ankara Yıldız Kızlar Süper Lig 5. Grup -> SET UP Spor Kulübü U16
        if ("ankara" in ct or not ct) and ("5" in gs) and ("gen" not in gs):
            if "set up" in rt:
                return "SET UP Spor Kulübü U16"
        # Ankara Yıldız Kızlar Süper Lig 1. Grup -> Ahmet Hamdi Tanpınar Ortaokulu SK - B U16
        if ("ankara" in ct or not ct) and ("1" in gs) and ("gen" not in gs):
            if "tanpinar" in rt or "tanpnar" in rt:
                return "Ahmet Hamdi Tanpınar Ortaokulu SK - B U16"
        # Ankara Yıldız Kızlar Süper Lig 6. Grup -> Ahmet Hamdi Tanpınar Ortaokulu SK U16
        if ("ankara" in ct or not ct) and ("6" in gs) and ("gen" not in gs):
            if "tanpinar" in rt or "tanpnar" in rt:
                return "Ahmet Hamdi Tanpınar Ortaokulu SK U16"
        # Ankara Yıldız Kızlar Süper Lig 2. Grup -> Başkent Arma Spor - B U16
        if ("ankara" in ct or not ct) and ("2" in gs) and ("gen" not in gs):
            if "arma" in rt:
                return "Başkent Arma Spor - B U16"
        # Ankara Yıldız Kızlar Süper Lig 3. Grup -> Başkent Arma Spor - A U16
        if ("ankara" in ct or not ct) and ("3" in gs) and ("gen" not in gs):
            if "arma" in rt:
                return "Başkent Arma Spor - A U16"
        # Ankara Yıldız Kızlar Süper Lig 3. Grup -> TED Ankara Kolejliler U16 (A Takımı)
        if ("ankara" in ct or not ct) and ("3" in gs) and ("gen" not in gs):
            if "ted" in rt or "kolej" in rt:
                return "TED Ankara Kolejliler U16"
        # Ankara Yıldız Kızlar Süper Lig 5. Grup -> TED Ankara Kolejliler - B U16
        if ("ankara" in ct or not ct) and ("5" in gs) and ("gen" not in gs):
            if "ted" in rt or "kolej" in rt:
                return "TED Ankara Kolejliler - B U16"
        # Balıkesir Yıldız Kızlar Süper Lig (U16) Merkez & Körfez
        if ("balikesir" in ct or not ct) and ("yildiz" in gs or "u16" in gs or "yk" in gs):
            if "havran" in rt:
                return "Havran Belediyespor Kulübü U16"
            if "altinoluk" in rt:
                return "Edremit Belediyesi Altınoluk Spor Kulübü - B U16"
            if "merkez" in rt and ("buyuksehir" in rt or "belediye" in rt):
                return "Balıkesir Büyükşehir Belediyespor Merkez U16"
            if "edremit" in rt and ("buyuksehir" in rt or "belediye" in rt):
                if "gure" in rt:
                    return "Edremit Belediyesi Gürespor Kulübü U16"
                return "Balıkesir Büyükşehir Belediyespor Edremit - B U16"
            if "dsi" in rt:
                return "Balıkesir DSİ Spor U16"
            if "ayvalik gelisim" in rt:
                return "Ayvalık Gelişim Spor Kulübü U16"
            if "kuzey ege" in rt:
                return "Kuzey Ege Gelişim Spor Kulübü U16"
        # Bursa Yıldız Kızlar Süper Lig (U16)
        if ("bursa" in ct or not ct) and ("yildiz" in gs or "u16" in gs or "yk" in gs):
            # C Grubu -> Nilüfer Belediyespor - B U16
            if ("c grubu" in gs or "- c" in gs or "-c" in gs or gs.endswith(" c")) and "nilufer" in rt:
                if not any(x in rt for x in ["besevler", "olimpik", "dsi"]):
                    return "Nilüfer Belediyespor - B U16"
            # B Grubu -> Bursa Fethiye 1973 Spor Kulübü - B U16
            if ("b grubu" in gs or "- b" in gs or "-b" in gs or gs.endswith(" b")) and "fethiye" in rt:
                return "Bursa Fethiye 1973 Spor Kulübü - B U16"
            # D Grubu -> Bursa Fethiye 1973 Spor Kulübü - A U16
            if ("d grubu" in gs or "- d" in gs or "-d" in gs or gs.endswith(" d")) and "fethiye" in rt:
                return "Bursa Fethiye 1973 Spor Kulübü - A U16"
        # Gaziantep Yıldız Kızlar Süper Lig (U16)
        if ("gaziantep" in ct or not ct) and ("yildiz" in gs or "u16" in gs or "yk" in gs):
            if "merinos" in rt:
                if bool(re.search(r"[\(\s\-]b([\s\)]|$)", rt)):
                    return "Merinos SK - B U16"
                return "Merinos SK U16"
            if "zeugma" in rt:
                if bool(re.search(r"[\(\s\-]b([\s\)]|$)", rt)):
                    return "Zeugma Spor Kulübü - B U16"
                return "Zeugma Spor Kulübü U16"
            if "anadolugucu" in rt:
                return "Anadolugücü Spor Kulübü U16"
            if "antepia" in rt:
                return "Antepia Spor Kulübü U16"
            if "dogus" in rt or "dogus27" in rt:
                return "Doğuş27 Spor Kulübü U16"
            if "belediye" in rt:
                return "Gaziantep Büyükşehir Belediyespor U16"
            if "gvg" in rt or "gelisim" in rt:
                return "Gaziantep Voleybol Gelişim 2023 Spor Kulübü U16"
        # Gaziantep Genç Kızlar Süper Lig (U18)
        if ("gaziantep" in ct or not ct) and ("genc" in gs or "u18" in gs or "gk" in gs):
            if "adrenalin" in rt:
                return "Adrenalin Rekor Spor Kulübü U18"
            if "anadolugucu" in rt:
                return "Anadolugücü Spor Kulübü U18"
            if "antepia" in rt:
                return "Antepia Spor Kulübü U18"
            if "mahmut" in rt or "dusun" in rt:
                return "Av. Mahmut Düşün MTAL U18"
            if "belediye" in rt:
                return "Gaziantep Büyükşehir Belediyespor U18"
            if "gvg" in rt or "gelisim" in rt:
                return "Gaziantep Voleybol Gelişim 2023 Spor Kulübü U18"
            if "merinos" in rt:
                return "Merinos SK U18"
            if "zeugma" in rt:
                return "Zeugma Spor Kulübü U18"
        # Çorum Genç Kızlar Süper Lig (U18)
        if ("corum" in ct or "çorum" in ct) and ("genc" in gs or "u18" in gs or "gk" in gs or not gs):
            if any(k in rt for k in ["genclik", "kahramanmaras", "genclikspor"]):
                return "Çorum Gençlik Spor Kulübü U18"

        # Zonguldak Genç Kızlar Süper Lig (U18)
        if "zonguldak" in ct and ("genc" in gs or "u18" in gs or "gk" in gs or not gs):
            if "eregli" in rt:
                if bool(re.search(r"[\(\s\-]b([\s\)]|$)", rt)):
                    return "Karadeniz Ereğli Voleybol Spor Kulübü - B U18"
                return "Karadeniz Ereğli Voleybol Spor Kulübü U18"
            if "devrek" in rt or "msa" in rt:
                return "Devrek MSA Voleybol Spor Kulübü U18"
            if "caycuma" in rt:
                return "Çaycuma Spor Kulübü U18"
            if "toga" in rt:
                return "TOGA Spor Kulübü U18"
            if "kadri" in rt or "yilmaz" in rt or "kyal" in rt:
                return "KYAL Spor Kulübü U18"
            if "mec" in rt:
                return "MEC Spor Kulübü U18"
            if "as spor" in rt:
                return "Zonguldak As Spor Kulübü U18"
            if "gsim" in rt:
                return "Zonguldak GSİM Spor Kulübü U18"

        # Zonguldak Yıldız Kızlar Süper Lig (U16)
        if "zonguldak" in ct and ("yildiz" in gs or "u16" in gs or "yk" in gs):
            if "topbasi" in rt:
                return "Merkez Topbaşı Spor Kulübü U16"
            if "as spor" in rt:
                return "Zonguldak As Spor Kulübü U16"
            if "mec" in rt:
                return "MEC Spor Kulübü U16"
            if "gsim" in rt:
                if bool(re.search(r"[\(\s\-]b([\s\)]|$)", rt)):
                    return "Zonguldak GSİM Spor Kulübü - B U16"
                return "Zonguldak GSİM Spor Kulübü U16"

        return None

    # Standings üzerinden ham -> çözülmüş/ayrıştırılmış isim haritası
    # Anahtar: (_norm(ham_isim), _norm(grup_veya_kategori)) -> final_name
    disambiguated_map = {}

    # 1. Puan durumu tablolarını tara ve çöz
    for grp, table in (standings or {}).items():
        if not isinstance(table, list):
            continue

        # Çekilen takımları puan durumundan filtrele
        table[:] = [
            row for row in table
            if not is_withdrawn_team(str(row.get("team", "")), city_name, grp, grp)
        ]
        for r_idx, row in enumerate(table, 1):
            row["rank"] = r_idx

        # Gruptaki takımları çöz ve grupla
        name_groups = {}  # resolved_name -> list of (row, raw_team)
        for row in table:
            if not isinstance(row, dict) or "team" not in row:
                continue
            raw_team = str(row["team"]).strip()
            override = _get_group_override(raw_team, grp, city_name)
            resolved = override or RESOLVE_TEAM_NAME(raw_team, grp, city_name)
            name_groups.setdefault(resolved, []).append((row, raw_team))

        suffixes = ["A", "B", "C", "D", "E", "F", "G"]

        for res_name, entries in name_groups.items():
            if len(entries) == 1:
                row, raw_team = entries[0]
                row["team"] = res_name
                disambiguated_map[(_norm(raw_team), _norm(grp))] = res_name
                disambiguated_map[(_norm(raw_team), "")] = res_name
                disambiguated_map[(_norm(res_name), _norm(grp))] = res_name
                disambiguated_map[(_norm(res_name), "")] = res_name
            else:
                # Birden fazla satır aynı çözümlenmiş isme sahip!
                # Farklı takımlar mı kontrol et (played > 0 veya farklı istatistikler)
                has_played = any((r.get("played") or 0) > 0 for r, _ in entries)
                stats_tuples = [
                    (
                        r.get("played", 0),
                        r.get("won", 0),
                        r.get("lost", 0),
                        r.get("points", 0),
                        r.get("sets_won", 0),
                        r.get("sets_lost", 0),
                        r.get("points_won", 0),
                        r.get("points_lost", 0),
                    )
                    for r, _ in entries
                ]
                distinct_stats = len(set(stats_tuples)) > 1
                distinct_raw = len(set(_norm(raw) for _, raw in entries)) > 1

                is_distinct = has_played or distinct_stats or distinct_raw or len(entries) > 1

                if is_distinct:
                    msg = (
                        f"⚠️ İsim çakışması tespit edildi: '{grp}' grubunda '{res_name}' "
                        f"ismi {len(entries)} kez geçiyor. Otomatik olarak ' - A', ' - B' sonekleriyle ayrıştırılıyor."
                    )
                    logger.warning(msg)
                    print(msg)

                    for i, (row, raw_team) in enumerate(entries):
                        sfx = suffixes[i] if i < len(suffixes) else f"T{i+1}"
                        disambiguated_name = f"{res_name} - {sfx}"
                        row["team"] = disambiguated_name
                        disambiguated_map[(_norm(raw_team), _norm(grp))] = disambiguated_name
                        disambiguated_map[(_norm(raw_team), "")] = disambiguated_name
                        disambiguated_map[(_norm(disambiguated_name), _norm(grp))] = disambiguated_name
                        disambiguated_map[(_norm(disambiguated_name), "")] = disambiguated_name
                else:
                    for row, raw_team in entries:
                        row["team"] = res_name
                        disambiguated_map[(_norm(raw_team), _norm(grp))] = res_name
                        disambiguated_map[(_norm(raw_team), "")] = res_name

    # Çekilen takımların maçlarını filtrele
    matches[:] = [
        m for m in (matches or [])
        if not (
            is_withdrawn_team(str(m.get("home_team", "")), m.get("city") or city_name, m.get("category", ""), m.get("group", ""))
            or is_withdrawn_team(str(m.get("away_team", "")), m.get("city") or city_name, m.get("category", ""), m.get("group", ""))
        )
    ]

    # 2. Maçları güncelle
    for m in (matches or []):
        cat = m.get("category", "")
        grp = m.get("group", "")
        m_city = m.get("city") or city_name

        keys_to_try = []
        if cat and grp:
            keys_to_try.append(_norm(f"{cat} - {grp}"))
        if grp:
            keys_to_try.append(_norm(grp))
        if cat:
            keys_to_try.append(_norm(cat))

        home_raw = re.sub(r"^\s*[\(\[]\s*h\s*[\)\]]\s*[-–—]?\s*", "", str(m.get("home_team", "")).strip(), flags=re.IGNORECASE).strip()
        away_raw = re.sub(r"^\s*[\(\[]\s*h\s*[\)\]]\s*[-–—]?\s*", "", str(m.get("away_team", "")).strip(), flags=re.IGNORECASE).strip()

        # Ev sahibi takımı çöz
        home_resolved = _get_group_override(home_raw, f"{cat} - {grp}", m_city)
        if not home_resolved:
            for k in keys_to_try:
                if (_norm(home_raw), k) in disambiguated_map:
                    home_resolved = disambiguated_map[(_norm(home_raw), k)]
                    break
        if not home_resolved:
            home_resolved = RESOLVE_TEAM_NAME(home_raw, cat, m_city)
            if home_resolved == home_raw and (_norm(home_raw), "") in disambiguated_map:
                home_resolved = disambiguated_map[(_norm(home_raw), "")]
        m["home_team"] = home_resolved

        # Deplasman takımını çöz
        away_resolved = _get_group_override(away_raw, f"{cat} - {grp}", m_city)
        if not away_resolved:
            for k in keys_to_try:
                if (_norm(away_raw), k) in disambiguated_map:
                    away_resolved = disambiguated_map[(_norm(away_raw), k)]
                    break
        if not away_resolved:
            away_resolved = RESOLVE_TEAM_NAME(away_raw, cat, m_city)
            if away_resolved == away_raw and (_norm(away_raw), "") in disambiguated_map:
                away_resolved = disambiguated_map[(_norm(away_raw), "")]
        m["away_team"] = away_resolved

def are_teams_compatible(tvf_h: str, tvf_a: str, vb_h: str, vb_a: str) -> bool:
    """TVF takımları ile Volleybox takımlarının temel isim benzerliğini doğrular."""
    if not tvf_h or not tvf_a or not vb_h or not vb_a:
        return False
    def _c(s: str) -> str:
        s = s.lower().replace("ı", "i").replace("ğ", "g").replace("ü", "u").replace("ş", "s").replace("ö", "o").replace("ç", "c").replace("i̇", "i")
        s = re.sub(r"\bu\d+\b", "", s)
        s = re.sub(r"[^a-z0-9]", "", s)
        return s
    th, ta, vh, va = _c(tvf_h), _c(tvf_a), _c(vb_h), _c(vb_a)
    if not th or not ta or not vh or not va:
        return False
    dir_match = (th in vh or vh in th) and (ta in va or va in ta)
    rev_match = (th in va or va in th) and (ta in vh or vh in ta)
    return dir_match or rev_match

def merge_volleybox_data(new_matches: list, existing_file: Path) -> list:
    """Mevcut dosyadaki volleybox verilerini yeni taranan mac listesine aktar.
    Boylece scraper calistiktan sonra synced volleybox bilgileri kaybolmaz."""
    if not existing_file.exists():
        return new_matches
    try:
        with open(existing_file, "r", encoding="utf-8") as f:
            existing_data = json.load(f)
    except Exception:
        return new_matches

    existing_matches = existing_data.get("matches", [])
    if not existing_matches:
        return new_matches

    # Anahtar: (home_team, away_team, date) -> volleybox bilgisi
    vb_lookup = {}
    for em in existing_matches:
        vb = em.get("volleybox")
        if vb and vb.get("synced"):
            h = em.get("home_team", "").strip()
            a = em.get("away_team", "").strip()
            vh = (vb.get("host_name") or "").strip()
            va = (vb.get("guest_name") or "").strip()
            # Yalnızca takımları birbiriyle uyumlu olan kayıtları sakla
            if are_teams_compatible(h, a, vh, va):
                key = (h, a, em.get("date", ""))
                vb_lookup[key] = vb

    empty_vb = {
        "synced": False,
        "match_id": None,
        "url": None,
        "host_name": None,
        "guest_name": None,
        "score": None,
        "has_score": False,
        "vb_date": None,
        "vb_time": None,
        "vb_hall": None,
        "discrepancy": {"has_diff": False}
    }

    merged_count = 0
    for nm in new_matches:
        h = nm.get("home_team", "").strip()
        a = nm.get("away_team", "").strip()

        # Eğer zaten synced görünüyorsa ama takımlar uyuşmuyorsa sıfırla
        if nm.get("volleybox", {}).get("synced"):
            vh = nm["volleybox"].get("host_name", "").strip()
            va = nm["volleybox"].get("guest_name", "").strip()
            if not are_teams_compatible(h, a, vh, va):
                nm["volleybox"] = empty_vb.copy()
            else:
                continue

        key = (h, a, nm.get("date", ""))
        vb = vb_lookup.get(key)

        if vb:
            nm["volleybox"] = vb
            merged_count += 1

    if merged_count > 0:
        print(f"  ✨ {merged_count} macin mevcut Volleybox verisi korundu.")
    return new_matches

MALATYA_EXCLUDED_GROUPS = ("Eleme", "Çeyrek Final", "Final Grubu", "Yarı Final Grubu", "3-4 Lük Maçı")


def excluded_by_current_rules(match, slug, city_name, matches, standings):
    """Bugünkü tarama kuralları bu eski maçı zaten dışarıda bırakıyor mu? Kanıtlanamıyorsa False."""
    category = match.get("category") or ""
    group = match.get("group") or ""
    development = "Gelişim Ligi" in category and slug in DEVELOPMENT_COMPETITIONS
    if is_excluded_tournament(group) or (not development and is_excluded_tournament(category)):
        return True
    if any(is_withdrawn_team(match.get(side), city_name, category, group) for side in ("home_team", "away_team")):
        return True
    if (slug == "ordu" and group == "İl Finali") or (slug == "malatya" and group in MALATYA_EXCLUDED_GROUPS):
        return True
    if slug == "adana" and category.startswith("Yıldız"):
        return True
    if "1. Lig" in category and slug not in ("istanbul", "izmir", "ankara"):
        if slug in ("manisa", "konya", "tekirdag", "adana"):
            return True
        # Aynı yaş grubunda Süper Lig varsa 1. Lig çekilmez
        super_league = f"{category.split()[0]} Kızlar Süper Lig"
        return any(m.get("category") == super_league for m in matches) or any(
            key.startswith(super_league) for key in standings)
    return False


def assess_snapshot(slug, city_name, previous, matches, standings):
    """Yeni veriyi son sağlam veriyle karşılaştır (ad eşlemeleri önce eski veriye de uygulanır)."""
    renamed = json.loads(json.dumps(previous or {}))
    apply_volleybox_names(renamed.get("matches") or [], renamed.get("standings") or {}, city_name)
    return review_snapshot(
        slug, previous, matches, standings,
        explains_match=lambda m: excluded_by_current_rules(m, slug, city_name, matches, standings),
        explains_table=is_excluded_tournament,
        season_cutoff=CURRENT_SEASON_CUTOFF,
        renamed=renamed.get("matches"),
    )


def load_snapshot(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return None


def scrape_single_city(city_info):
    """İli tarar; istenirse gördüğü ham satırları özel klasöre de yazar (varsayılan kapalı)."""
    captures = []
    try:
        return _scrape_single_city(city_info, captures)
    finally:
        for capture in captures:
            capture.save()


def _scrape_single_city(city_info, captures):
    ilid = str(city_info.get("ilid", "")).strip()
    ilid_int = int(ilid) if ilid.isdigit() else 0
    name = OFFICIAL_CITIES.get(ilid_int, clean_str(city_info.get("name") or "Bilinmeyen"))
    url_raw = city_info.get("url", "")
    
    clean_url = url_raw.replace("https://", "").replace("http://", "").split("/")[0]
    subdomain = clean_url.replace(".voleyboliltemsilciligi.com", "").strip().lower()

    # Sitede gösterilmeyecek şehirler
    if subdomain in EXCLUDED_SLUGS:
        return {
            "ilid": ilid,
            "name": name,
            "slug": subdomain,
            "url": url_raw,
            "status": "Devre Dışı",
            "matches_count": 0,
            "standings_count": 0,
            "data_file": None,
            "excluded": True
        }

    if not subdomain:
        return {
            "ilid": ilid,
            "name": name,
            "slug": "unknown",
            "url": url_raw,
            "status": "URL Tanımlı Değil",
            "matches_count": 0,
            "standings_count": 0,
            "data_file": None
        }

    puan_url = f"https://{subdomain}.voleyboliltemsilciligi.com/PuanDurumu"

    def get_fallback_result(fallback_status):
        city_file = CITIES_DIR / f"{subdomain}.json"
        if city_file.exists():
            try:
                with open(city_file, "r", encoding="utf-8") as f:
                    cached_data = json.load(f)
                cached_matches = cached_data.get("matches", [])
                cached_standings = cached_data.get("standings", {})
                # Eski sezona ait verileri fallback olarak yukleme, dosyayi temizle
                has_current = any((m.get("date") or "") >= CURRENT_SEASON_CUTOFF for m in cached_matches) if cached_matches else False
                if cached_matches and not has_current:
                    try:
                        city_file.unlink(missing_ok=True)
                    except Exception:
                        pass
                    return {
                        "ilid": ilid,
                        "name": name,
                        "slug": subdomain,
                        "url": puan_url,
                        "status": "Fikstür Açıklanmadı",
                        "fetch_status": "failed",
                        "fetch_error": fallback_status,
                        "matches_count": 0,
                        "standings_count": 0,
                        "data_file": None
                    }
                m_count = len(cached_matches)
                s_count = len(cached_standings)
                if m_count > 0 or s_count > 0:
                    status_lbl = f"Aktif ({m_count} Maç Mevcut)" if m_count > 0 else f"Puan Durumu Var ({s_count} Tablo)"
                    return {
                        "ilid": ilid,
                        "name": name,
                        "slug": subdomain,
                        "url": puan_url,
                        "status": f"Önbellek: {fallback_status} — {status_lbl}",
                        "fetch_status": "cached",
                        "fetch_error": fallback_status,
                        "matches_count": m_count,
                        "standings_count": s_count,
                        "data_file": f"data/cities/{subdomain}.json"
                    }
            except Exception:
                pass
        return {
            "ilid": ilid,
            "name": name,
            "slug": subdomain,
            "url": puan_url,
            "status": fallback_status,
            "fetch_status": "failed",
            "fetch_error": fallback_status,
            "matches_count": 0,
            "standings_count": 0,
            "data_file": None
        }

    notes = {}

    def hold_previous(city_file, matches, standings):
        """Açıklanamayan kayıp varsa son sağlam veriyi koru."""
        review = assess_snapshot(subdomain, name, load_snapshot(city_file), matches, standings)
        if review["explained"]:
            notes["excluded_by_rule"] = review["explained"]
        if not review["held"]:
            return None
        # Onay yalnızca bu kayıp kümesi içindir; hiçbir şey okunamayan tarama onaylanamaz
        if city_info.get("accept_shrink") == review["fingerprint"] and (matches or standings):
            notes["accepted_shrink"] = {k: review[k] for k in ("fingerprint", "missing", "standings_lost")}
            return None
        reason = f"{len(review['missing'])} maç, {len(review['standings_lost'])} puan tablosu eksik"
        return dict(get_fallback_result(f"Eksik tarama ({reason})"), incomplete=True,
                    review={k: review[k] for k in ("fingerprint", "missing", "standings_lost")})

    # Istanbul ozel durumu: Test edilmis canli motoru calistir
    if subdomain == "istanbul" and fetch_istanbul_live_data:
        try:
            ist_data = fetch_istanbul_live_data()
            matches = ist_data.get("matches", [])
            standings = ist_data.get("standings", {})
            apply_volleybox_names(matches, standings, "İstanbul")
            
            # Mevcut volleybox verilerini koru
            city_file = CITIES_DIR / "istanbul.json"
            held = hold_previous(city_file, matches, standings)
            if held:
                return held
            ist_data["matches"] = merge_volleybox_data(matches, city_file)
            
            write_source_snapshot(city_file, ist_data)
            write_source_snapshot(FIXTURES_JSON, ist_data)

            return {
                "ilid": "34",
                "name": "İstanbul",
                "slug": "istanbul",
                "url": "https://istanbul.voleyboliltemsilciligi.com/PuanDurumu",
                "status": f"Aktif ({len(matches)} Maç Mevcut)",
                "matches_count": len(matches),
                "standings_count": len(standings),
                "data_file": "data/cities/istanbul.json",
                **notes,
            }
        except Exception as ex:
            return get_fallback_result(f"Hata: {ex}")

    # Diğer iller
    client = httpx.Client(
        headers={"User-Agent": HEADERS["User-Agent"]},
        timeout=httpx.Timeout(connect=10.0, read=15.0, write=10.0, pool=10.0),
        follow_redirects=True,
    )
    
    capture = match_source.start(subdomain, CURRENT_SEASON_CUTOFF)
    if capture:
        captures.append(capture)

    try:
        r0 = client.get(puan_url)
        if r0.status_code == 200 and "puandurumu" not in str(r0.url).lower():
            r0 = client.get(puan_url)
        if r0.status_code != 200:
            return get_fallback_result(f"HTTP {r0.status_code}")
    except Exception:
        return get_fallback_result("Bağlantı Zaman Aşımı")

    soup = BeautifulSoup(decode_html(r0), "html.parser")
    state = {inp.get("name"): inp.get("value", "") for inp in soup.find_all("input") if inp.get("name")}
    for s in soup.find_all("select"):
        if s.get("name"):
            o = s.find("option", selected=True) or s.find("option")
            state[s.get("name")] = o.get("value", "") if o else ""

    def update_state(st, delta_text):
        tokens = delta_text.split("|")
        for i in range(len(tokens)):
            if tokens[i] == "hiddenField" and i + 2 < len(tokens):
                st[tokens[i+1]] = tokens[i+2]

    # Kadın (B)
    p = state.copy()
    p["ctl00$ScriptManager1"] = "ctl00$icerik$UpdatePanel|ctl00$icerik$ddlsbe"
    p["__EVENTTARGET"] = "ctl00$icerik$ddlsbe"
    p["__ASYNCPOST"] = "true"
    p["ctl00$icerik$ddlsbe"] = "B"
    try:
        r_b = client.post(puan_url, data=p, headers=HEADERS)
        r_b.raise_for_status()
        update_state(state, decode_html(r_b))
    except Exception:
        return get_fallback_result("Kadın kategorisi okunamadı")

    city_matches = []
    seen_matches = set()
    city_standings = {}
    halls_set = set()
    match_counter = 1

    if subdomain in ("adana",):
        target_kumes = [
            ("GKSL", "Genç Kızlar Süper Lig", "Genç"),
        ]
    elif subdomain in ("manisa", "konya"):
        # Manisa ve Konya Genç Kızlar 1. Ligi hariç tutuldu
        target_kumes = [
            ("GKSL", "Genç Kızlar Süper Lig", "Genç"),
            ("YKSL", "Yıldız Kızlar Süper Lig", "Yıldız"),
        ]
    elif subdomain in ("diyarbakir", "burdur"):
        # Diyarbakır ve Burdur il temsilciliği Yıldız Kızlar maçlarını YK1L (Yıldız Kızlar 1. Ligi) altında yayınlıyor
        target_kumes = [
            ("GKSL", "Genç Kızlar Süper Lig", "Genç"),
            ("GK1L", "Genç Kızlar 1. Ligi", "Genç"),
            ("YKSL", "Yıldız Kızlar Süper Lig", "Yıldız"),
            ("YK1L", "Yıldız Kızlar 1. Ligi", "Yıldız"),
        ]
    else:
        target_kumes = [
            ("GKSL", "Genç Kızlar Süper Lig", "Genç"),
            ("GK1L", "Genç Kızlar 1. Ligi", "Genç"),
            ("YKSL", "Yıldız Kızlar Süper Lig", "Yıldız"),
        ]

    if subdomain in DEVELOPMENT_COMPETITIONS:
        target_kumes.extend([
            ("GKGL", "Genç Kızlar Gelişim Ligi", "Genç"),
            ("YKGL", "Yıldız Kızlar Gelişim Ligi", "Yıldız"),
        ])

    has_super_lig_by_age = {"Genç": False, "Yıldız": False}

    for kume_code, cat_name, age_group in target_kumes:
        # İstanbul, İzmir ve Ankara dışındaki illerde aynı yaş grubunda Süper Lig varsa 1. Lig'i çekme
        if (
            kume_code in ("GK1L", "YK1L")
            and subdomain not in ("istanbul", "izmir", "ankara")
            and has_super_lig_by_age.get(age_group)
        ):
            continue
        p_k = state.copy()
        p_k["ctl00$ScriptManager1"] = "ctl00$icerik$UpdatePanel|ctl00$icerik$ddlskume"
        p_k["__EVENTTARGET"] = "ctl00$icerik$ddlskume"
        p_k["__ASYNCPOST"] = "true"
        p_k["ctl00$icerik$ddlsbe"] = "B"
        p_k["ctl00$icerik$ddlskume"] = kume_code
        try:
            r_k = client.post(puan_url, data=p_k, headers=HEADERS)
            r_k.raise_for_status()
            r_k_text = decode_html(r_k)
            update_state(state, r_k_text)
        except Exception:
            return get_fallback_result("Kategori okunamadı; kısmi veri kaydedilmedi")

        tokens = r_k_text.split("|")
        comps = []
        for i in range(len(tokens)):
            if tokens[i] == "updatePanel":
                s_p = BeautifulSoup(tokens[i+2], "html.parser")
                comp_sel = s_p.find("select", id="icerik_ddlSyarismaadi")
                if comp_sel:
                    for opt in comp_sel.find_all("option"):
                        val = opt.get("value")
                        txt = clean_str(opt.text)
                        if val and val not in ["0", "-1", "Seçiniz", "Seciniz"]:
                            comps.append((val, txt))

        if capture:
            capture.league(kume_code, comps, r_k_text)

        for c_val, c_text in comps:
            seen = capture.competition(kume_code, c_val, c_text) if capture else None
            # Kurumlar arası / kamu / okul sporları / büyük kadınlar / midi / küçük / özel turnuvaları filtrele
            if not is_club_competition(subdomain, kume_code, c_val, c_text):
                continue

            if subdomain in ("manisa", "tekirdag") and ("1. lig" in cat_name.lower() or "gk1l" in kume_code.lower()):
                continue

            development = kume_code in ("GKGL", "YKGL")
            group_name = "Tek Grup" if development else extract_group_name(c_text)
            if subdomain == "malatya" and group_name in MALATYA_EXCLUDED_GROUPS:
                continue
            if subdomain == "ordu" and group_name == "İl Finali":
                continue
            if subdomain == "kocaeli":
                tr_comp = c_text.replace("İ", "i").replace("I", "ı").lower()
                if "gebze" in tr_comp:
                    group_name = "A Grubu"
                elif any(k in tr_comp for k in ["izmit", "korfez", "körfez"]):
                    group_name = "B Grubu"
            elif subdomain == "antalya":
                tr_comp = c_text.replace("İ", "i").replace("I", "ı").lower()
                if "doğu" in tr_comp or "dogu" in tr_comp:
                    group_name = "C Grubu"
            elif subdomain == "zonguldak":
                tr_comp = c_text.replace("İ", "i").replace("I", "ı").lower()
                tr_grp = group_name.replace("İ", "i").replace("I", "ı").lower()
                if age_group == "Genç" or "genc" in cat_name.lower() or kume_code in ["GKSL", "GK1L"]:
                    if any(k in tr_comp or k in tr_grp for k in ["eregli", "ereğli"]):
                        group_name = "A Grubu"
                    elif any(k in tr_comp or k in tr_grp for k in ["caycuma", "çaycuma"]):
                        group_name = "B Grubu"
                    elif "merkez" in tr_comp or "merkez" in tr_grp:
                        group_name = "C Grubu"
            elif subdomain == "mersin":
                tr_grp = group_name.replace("İ", "i").replace("I", "ı").lower()
                if "final" in tr_grp and "yarı" not in tr_grp and "yari" not in tr_grp:
                    group_name = "Final Grubu"
            elif subdomain == "kirklareli":
                # Kırklareli il temsilciliği tek grup olmasına rağmen sehven '1. Grup' yazmıştır
                if group_name in ("1. Grup", "1.Grup", "1. grup", "Grup 1", "Grup 1.", "1. Grup ( Merkez )"):
                    group_name = "Tek Grup"
            standings_key = f"{cat_name} - {group_name}"

            p_c = state.copy()
            p_c["ctl00$ScriptManager1"] = "ctl00$icerik$UpdatePanel|ctl00$icerik$ddlSyarismaadi"
            p_c["__EVENTTARGET"] = "ctl00$icerik$ddlSyarismaadi"
            p_c["__ASYNCPOST"] = "true"
            p_c["ctl00$icerik$ddlsbe"] = "B"
            p_c["ctl00$icerik$ddlskume"] = kume_code
            p_c["ctl00$icerik$ddlSyarismaadi"] = c_val
            if capture:
                capture.request(seen, group_name)
            try:
                r_c = client.post(puan_url, data=p_c, headers=HEADERS)
                r_c.raise_for_status()
                r_c_text = decode_html(r_c)
                update_state(state, r_c_text)
            except Exception:
                return get_fallback_result("Grup okunamadı; kısmi veri kaydedilmedi")

            if capture:
                capture.page(seen, r_c_text)
            tokens_c = r_c_text.split("|")
            for k in range(len(tokens_c)):
                if tokens_c[k] == "updatePanel":
                    soup_c = BeautifulSoup(tokens_c[k+2], "html.parser")
                    
                    # Puan durumu
                    standings_table = soup_c.find("table", id=lambda x: x and "GvTemplate" in x)
                    if standings_table:
                        gr_st = []
                        r_idx = 1
                        for tr in standings_table.find_all("tr")[1:]:
                            tds = [clean_str(td.text) for td in tr.find_all("td")]
                            if len(tds) >= 8:
                                t_name = tds[1]
                                if "deneme" in t_name.lower() or "test" in t_name.lower() or is_withdrawn_team(t_name, name, cat_name, group_name):
                                    continue
                                try:
                                    played = int(tds[2]) if tds[2].isdigit() else 0
                                    won = int(tds[3]) if tds[3].isdigit() else 0
                                    lost = int(tds[4]) if tds[4].isdigit() else 0
                                    sets_won = int(tds[5]) if tds[5].isdigit() else 0
                                    sets_lost = int(tds[6]) if tds[6].isdigit() else 0
                                    points = parse_standing_points(tds[7])
                                except Exception:
                                    played = won = lost = sets_won = sets_lost = points = 0
                                gr_st.append({
                                    "rank": r_idx, "team": t_name, "played": played, "won": won,
                                    "lost": lost, "points": points, "sets_won": sets_won,
                                    "sets_lost": sets_lost, "form": []
                                })
                                r_idx += 1
                        if gr_st:
                            city_standings[standings_key] = gr_st
                            if kume_code in ("GKSL", "YKSL"):
                                has_super_lig_by_age[age_group] = True

                    # Fikstür maçları (Sadece tarihi açıklananlar)
                    matches_table = soup_c.find("table", id="icerik_gvmusabakaliste")
                    if matches_table:
                        for tr in matches_table.find_all("tr")[1:]:
                            tds = [clean_str(td.text) for td in tr.find_all("td")]
                            if len(tds) >= 8:
                                raw_date = tds[1]
                                if not raw_date or "." not in raw_date:
                                    continue
                                parts = raw_date.split(".")
                                if len(parts) == 3:
                                    iso_date = f"{parts[2]}-{int(parts[1]):02d}-{int(parts[0]):02d}"
                                else:
                                    continue

                                raw_time = tds[2] or "--:--"
                                if development and (iso_date < CURRENT_SEASON_CUTOFF or not re.fullmatch(r"(?:[01]?\d|2[0-3]):[0-5]\d", raw_time)):
                                    continue
                                raw_hall = tds[3] or "Açıklanacak"
                                home = re.sub(r"^\s*[\(\[]\s*h\s*[\)\]]\s*[-–—]?\s*", "", tds[4], flags=re.IGNORECASE).strip()
                                score_h = tds[5]
                                score_a = tds[6]
                                away = re.sub(r"^\s*[\(\[]\s*h\s*[\)\]]\s*[-–—]?\s*", "", tds[7], flags=re.IGNORECASE).strip()
                                raw_sets = tds[8] if len(tds) > 8 else ""

                                if "deneme" in home.lower() or "deneme" in away.lower() or "test" in home.lower() or "test" in away.lower():
                                    continue

                                if is_withdrawn_team(home, name, cat_name, group_name) or is_withdrawn_team(away, name, cat_name, group_name):
                                    continue

                                if raw_hall and raw_hall != "Açıklanacak":
                                    halls_set.add(raw_hall)

                                is_finished = bool(score_h and score_a and (score_h.isdigit() or score_a.isdigit()))
                                status = "finished" if is_finished else "upcoming"
                                score_str = f"{score_h} - {score_a}" if is_finished else "- : -"

                                match_id = f"{subdomain}-{iso_date.replace('-','')}-{match_counter:03d}"
                                match_counter += 1

                                set_scores = re.findall(r"\((\d+-\d+)\)", raw_sets) if raw_sets else []

                                is_forfeit = False
                                clean_sets = [s.replace(" ", "").replace(":", "-") for s in set_scores]
                                if (
                                    clean_sets == ["25-0", "25-0", "25-0"]
                                    or clean_sets == ["0-25", "0-25", "0-25"]
                                    or clean_sets.count("25-0") >= 3
                                    or clean_sets.count("0-25") >= 3
                                ):
                                    is_forfeit = True
                                raw_context = f"{tds[4] if len(tds)>4 else ''} {tds[7] if len(tds)>7 else ''} {raw_sets}"
                                if bool(re.search(r"[\(\[]\s*h\s*[\)\]]|hükmen|hukmen", raw_context, re.IGNORECASE)):
                                    is_forfeit = True

                                dedup_key = (iso_date, raw_time, home, away)
                                if dedup_key in seen_matches:
                                    continue
                                seen_matches.add(dedup_key)

                                match_data = {
                                    "id": match_id,
                                    "city": name,
                                    "date": iso_date,
                                    "time": raw_time,
                                    "hall": raw_hall,
                                    "category": cat_name,
                                    "age_group": age_group,
                                    "gender": "Kız",
                                    "group": group_name,
                                    "match_no": tds[0],
                                    "home_team": home,
                                    "away_team": away,
                                    "score": score_str,
                                    "home_score": int(score_h) if is_finished and score_h.isdigit() else None,
                                    "away_score": int(score_a) if is_finished and score_a.isdigit() else None,
                                    "set_scores": set_scores,
                                    "status": status,
                                }
                                if is_forfeit:
                                    match_data["forfeit"] = True
                                city_matches.append(match_data)
                                if kume_code in ("GKSL", "YKSL"):
                                    has_super_lig_by_age[age_group] = True

    if capture:
        capture.finished = True

    used_cache = False
    data_file_rel = None
    if city_matches or city_standings:
        apply_volleybox_names(city_matches, city_standings, name)
        if subdomain == "hatay":
            split_hatay_quarter_and_final(city_matches, city_standings)
        elif subdomain == "diyarbakir":
            split_diyarbakir_u16_playoffs(city_matches, city_standings)
        elif subdomain == "sirnak":
            # Şırnak il temsilciliği Ocak 2027 maçlarını sehven 2026 yılıyla girmiş
            for m in city_matches:
                d_str = m.get("date") or ""
                if d_str.startswith("2026-01-"):
                    m["date"] = "2027-" + d_str[5:]
        held = hold_previous(CITIES_DIR / f"{subdomain}.json", city_matches, city_standings)
        if held:
            return held
        apply_volleybox_halls(city_matches, halls_set, name)
        city_payload = {
            "updated_at": datetime.now().astimezone().isoformat(),
            "city": name,
            "slug": subdomain,
            "title": f"TVF {name} Genç & Yıldız Kızlar Süper Lig",
            "total_matches": len(city_matches),
            "source": f"https://{subdomain}.voleyboliltemsilciligi.com",
            "filters": {
                "categories": ["Tümü", "Genç Kızlar Süper Lig"] if subdomain in ("adana",) else (
                    ["Tümü", "Genç Kızlar Süper Lig", "Yıldız Kızlar Süper Lig"] if subdomain in ("manisa", "tekirdag") else (
                        ["Tümü", "Genç Kızlar Süper Lig", "Genç Kızlar 1. Lig 1. Bölge", "Genç Kızlar 1. Lig 2. Bölge", "Genç Kızlar 1. Lig 3. Bölge", "Genç Kızlar 1. Lig 4. Bölge", "Genç Kızlar 1. Lig 5. Bölge", "Yıldız Kızlar Süper Lig"]
                        if subdomain == "istanbul" else ["Tümü", "Genç Kızlar Süper Lig", "Genç Kızlar 1. Ligi", "Yıldız Kızlar Süper Lig"]
                    )
                ),
                "age_groups": ["Tümü", "Genç"] if subdomain in ("adana",) else ["Tümü", "Genç", "Yıldız"],
                "genders": ["Kız"],
                "halls": ["Tümü"] + sorted(list(halls_set)),
            },
            "standings": city_standings,
            "matches": city_matches,
        }
        city_file = CITIES_DIR / f"{subdomain}.json"
        # Mevcut volleybox verilerini koru
        if subdomain in DEVELOPMENT_COMPETITIONS:
            city_payload["filters"]["categories"] = ["Tümü"] + sorted(
                {m["category"] for m in city_matches} | {key.split(" - ")[0] for key in city_standings}
            )
        city_payload["matches"] = merge_volleybox_data(city_matches, city_file)
        write_source_snapshot(city_file, city_payload)
        if subdomain == "istanbul":
            write_source_snapshot(FIXTURES_JSON, city_payload)
        data_file_rel = f"data/cities/{subdomain}.json"
    else:
        # Eğer bu taramada yeni maç bulunamadıysa ama diskte önceden kaydedilmiş aktif veri varsa koru
        held = hold_previous(CITIES_DIR / f"{subdomain}.json", [], {})
        if held:
            return held
        city_file = CITIES_DIR / f"{subdomain}.json"
        if city_file.exists():
            try:
                with open(city_file, "r", encoding="utf-8") as f:
                    cached_data = json.load(f)
                cached_matches = cached_data.get("matches", [])
                cached_standings = cached_data.get("standings", {})
                # Eski sezon verilerini koruma, temizle
                has_current = any((m.get("date") or "") >= CURRENT_SEASON_CUTOFF for m in cached_matches) if cached_matches else False
                if cached_matches and not has_current:
                    try:
                        city_file.unlink(missing_ok=True)
                    except Exception:
                        pass
                    cached_matches = []
                    cached_standings = {}
                elif cached_matches or cached_standings:
                    used_cache = True
                    apply_volleybox_names(cached_matches, cached_standings, name)
                    city_matches = cached_matches
                    city_standings = cached_standings
                    data_file_rel = f"data/cities/{subdomain}.json"
            except Exception:
                pass

    status_label = (
        f"Aktif ({len(city_matches)} Maç Mevcut)"
        if city_matches
        else (f"Puan Durumu Var ({len(city_standings)} Tablo)" if city_standings else "Fikstür Açıklanmadı")
    )
    result = {
        "ilid": ilid,
        "name": name,
        "slug": subdomain,
        "url": puan_url,
        "status": f"Önbellek: kaynak yeni veri döndürmedi — {status_label}" if used_cache else status_label,
        "matches_count": len(city_matches),
        "standings_count": len(city_standings),
        "data_file": data_file_rel
    }
    if used_cache:
        result.update(fetch_status="cached", fetch_error="kaynak veri döndürmedi", incomplete=True)
    result.update(notes)
    return result

def stamp_refresh(result, previous_entry, now):
    """İl kaydına son denemeyi ve son eksiksiz başarıyı ayrı ayrı yaz."""
    if result.get("excluded"):
        return
    result["last_attempt_at"] = now
    if not result.get("fetch_status"):
        result.update(refresh_state="success", last_success_at=now)
        return
    result["refresh_state"] = "partial" if result.get("incomplete") else "failed"
    snapshot = load_snapshot(CITIES_DIR / f"{result.get('slug')}.json") or {}
    result["last_success_at"] = previous_entry.get("last_success_at") or snapshot.get("last_success_at")


def write_override_log(results, reason, now):
    """Kabul edilen ve kuralla açıklanan her kaybı denetlenebilir biçimde kaydet."""
    entries = []
    for result in results:
        slug = result.get("slug")
        accepted = result.pop("accepted_shrink", None)
        if accepted:
            entries.append({"at": now, "kind": "operator", "city": slug, "reason": reason, **accepted})
        removed = result.pop("excluded_by_rule", None)
        if removed:
            entries.append({"at": now, "kind": "current-rule", "city": slug, "missing": removed})
    if not entries:
        return
    path = BASE_DIR / "data" / "scrape-overrides.json"
    log = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    atomic_write_json(path, log + entries, ensure_ascii=False, indent=2)


def main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(description="TVF İl Temsilcilikleri Canlı Veri Çekici")
    parser.add_argument("--city", default=None, help="Yalnızca belirli bir ili tara (ör: istanbul, izmir)")
    parser.add_argument("--force", "-f", action="store_true", help="1 saat (60 dakika) bekleme kuralını yoksay ve zorla çalıştır")
    parser.add_argument("--local-only", action="store_true", help="Yalnızca yerel TVF JSON verisini güncelle; Volleybox ve Supabase senkronizasyonunu çalıştırma")
    parser.add_argument("--stale-only", action="store_true", help="Yalnızca 24 saatten eski aktif şehir snapshotlarını yenile")
    parser.add_argument("--workers", type=int, choices=range(1, 19), default=6, help="Eşzamanlı şehir sayısı (varsayılan: 6)")
    parser.add_argument("--push-supabase", action="store_true", help="Tarama sonrası JSON verisini Supabase'e aktar (varsayılan: aktarılmaz)")
    parser.add_argument("--accept-shrink", metavar="PARMAK_IZI", help="--city ile: cities.json 'review' alanındaki kayıp kümesini kabul et")
    parser.add_argument("--reason", help="--accept-shrink gerekçesi (denetim kaydına yazılır)")
    args = parser.parse_args(argv)
    if args.push_supabase and args.local_only:
        parser.error("--push-supabase ile --local-only birlikte kullanılamaz")
    if args.accept_shrink and not (args.city and (args.reason or "").strip()):
        parser.error("--accept-shrink için --city ve --reason zorunludur")

    COOLDOWN_MINUTES = 60

    # 1 Saat Kontrolü: İki çekme arasında minimum 60 dk olmalı. Sadece --force veya tek il taramasında atlanır.
    if not args.force and not args.city and CITIES_INDEX_JSON.exists():
        try:
            with open(CITIES_INDEX_JSON, "r", encoding="utf-8") as f:
                last_data = json.load(f)
                last_updated_str = last_data.get("last_scan_at") or last_data.get("updated_at")
                if last_updated_str:
                    last_dt = datetime.fromisoformat(last_updated_str)
                    now_dt = datetime.now().astimezone()
                    if last_dt.tzinfo is None:
                        last_dt = last_dt.astimezone()
                    elapsed_seconds = (now_dt - last_dt).total_seconds()
                    if elapsed_seconds < COOLDOWN_MINUTES * 60:
                        elapsed_min = max(0.0, elapsed_seconds / 60)
                        remaining_min = COOLDOWN_MINUTES - elapsed_min
                        print("=" * 80)
                        print(f"⏳ [KORUMA] 81 il taraması için iki çekme arasında minimum 1 saat ({COOLDOWN_MINUTES} dakika) olmalıdır.")
                        print(f"   Son tarama : {elapsed_min:.1f} dakika önce yapıldı ({last_dt.strftime('%H:%M:%S')}).")
                        print(f"   Kalan süre : {remaining_min:.1f} dakika beklenmesi gerekiyor.")
                        print(f"   ⚠️ Tarama atlandı. Bu kural yalnızca manuel kullanıcı talebinde bozulabilir.")
                        print(f"   💡 Zorla çalıştırmak için: python scripts/scrape_all_provinces.py --force")
                        print("=" * 80)
                        return EXIT_SKIPPED
        except Exception as e:
            logger.warning(f"Son tarama zamanı kontrol edilirken hata: {e}")

    if args.force and not args.city:
        print("⚡ [MANUEL TALEP] 1 saat bekleme kuralı manuel olarak aşıldı, tam tarama başlatılıyor...")

    print("=" * 80)
    print("🏆 TVF 81 İL VOLEYBOL İL TEMSİLCİLİĞİ CANLI TARAMA VE VERİ MOTORU")
    print("=" * 80)
    status_path = BASE_DIR / "data" / "scrape-status.json"
    record_scan_status(status_path, "running")
    print("📡 Merkezi il dizini (https://voleyboliltemsilciligi.com/api/cities) sorgulanıyor...")
    
    try:
        r = httpx.get("https://voleyboliltemsilciligi.com/api/cities", timeout=12.0)
        cities_raw = r.json()
        if not isinstance(cities_raw, list) or not cities_raw or not all(isinstance(c, dict) for c in cities_raw):
            raise ValueError("il listesi boş veya beklenmeyen biçimde")
    except Exception as e:
        record_scan_status(status_path, "failure")
        index = load_snapshot(CITIES_INDEX_JSON)
        if index and not args.city:
            index.update(last_attempt_at=datetime.now().astimezone().isoformat(), refresh_state="failed")
            atomic_write_json(CITIES_INDEX_JSON, index, ensure_ascii=False, indent=2, min_keys=["cities"])
        print(f"❌ Hata: TVF Merkezi API'sine ulaşılamadı: {e}")
        return EXIT_FAILURE

    cities = []
    target_city = args.city.lower().strip() if args.city else None
    for c in cities_raw:
        ilid = str(c.get("ilid", "")).strip()
        ilid_num = int(ilid) if ilid.isdigit() else 999
        name = OFFICIAL_CITIES.get(ilid_num, clean_str(c.get("name") or ""))
        url = c.get("url", "")
        if name:
            subdomain = url.replace("https://", "").replace("http://", "").split("/")[0].replace(".voleyboliltemsilciligi.com", "").strip().lower()
            if target_city:
                if target_city not in [subdomain, ilid, name.lower()]:
                    continue
            if args.stale_only:
                from scripts.data_freshness import is_data_fresh_enough
                candidate = CITIES_DIR / f"{subdomain}.json"
                if not candidate.exists():
                    continue
                try:
                    snapshot = json.loads(candidate.read_text(encoding="utf-8"))
                    if snapshot.get("last_success_at"):
                        snapshot["updated_at"] = snapshot["last_success_at"]
                    if is_data_fresh_enough(snapshot):
                        continue
                except (ValueError, OSError):
                    pass
            cities.append({"name": name, "ilid": ilid, "url": url, "accept_shrink": args.accept_shrink})

    if not cities and not args.stale_only:
        record_scan_status(status_path, "failure")
        print(f"❌ Hata: taranacak il bulunamadı ({args.city or 'il listesi'}).")
        return EXIT_FAILURE

    def get_id(x):
        try: return int(x["ilid"])
        except: return 999
    cities.sort(key=get_id)
    total_cities = len(cities)

    print(f"✅ Toplam {total_cities} il tespit edildi. Gerçek zamanlı tarama başlatılıyor...\n")

    results = []
    completed_count = 0
    active_match_count = 0
    active_city_count = 0
    total_matches_all = 0
    known_entries = {str(c.get("ilid")): c for c in (load_snapshot(CITIES_INDEX_JSON) or {}).get("cities", [])}

    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        future_to_city = {executor.submit(scrape_single_city, c): c for c in cities}
        for future in as_completed(future_to_city):
            completed_count += 1
            city = future_to_city[future]
            city_name = city["name"]
            plate = city.get("ilid", "")
            try:
                res = future.result()
                results.append(res)
                m_count = res.get("matches_count", 0)
                st_count = res.get("standings_count", 0)
                if m_count > 0:
                    active_match_count += 1
                    total_matches_all += m_count
                    extra = f"🔥 {m_count} Maç | {st_count} Puan Tablosu Bulundu!"
                elif st_count > 0:
                    extra = f"Puan Durumu Mevcut ({st_count} Tablo)"
                if m_count > 0 or st_count > 0:
                    active_city_count += 1
                else:
                    extra = res.get("status", "Taranıyor...")
                render_progress(completed_count, total_cities, plate, city_name, extra)
            except Exception as ex:
                # Çöken il indeksten düşmesin: önceki kaydı başarısız olarak işaretle
                entry = known_entries.get(str(plate)) or {
                    "ilid": plate, "name": city_name, "url": city.get("url", ""),
                    "slug": city.get("url", "").split("//")[-1].split(".")[0],
                    "matches_count": 0, "standings_count": 0, "data_file": None,
                }
                results.append(dict(entry, status=f"Hata: {ex}", fetch_status="failed", fetch_error=str(ex)))
                render_progress(completed_count, total_cities, plate, city_name, f"Hata: {ex}")

    if sys.stdout.isatty():
        sys.stdout.write("\n")
    print("\n" + "=" * 80)
    cached_count = sum("Önbellek" in str(c.get("status", "")) for c in results)
    print(f"Tarama tamamlandı: {len(results)} il sorgulandı, {cached_count} ilde eski veri korundu.")
    print("=" * 80)
    
    results.sort(key=lambda x: int(x["ilid"]) if str(x["ilid"]).isdigit() else 999)
    
    full_scan = not (args.city or args.stale_only)
    previous_index = load_snapshot(CITIES_INDEX_JSON) or {}
    now = datetime.now().astimezone().isoformat()
    for result in results:
        stamp_refresh(result, known_entries.get(str(result.get("ilid"))) or {}, now)
    write_override_log(results, args.reason, now)

    all_cities = results
    if not full_scan and previous_index:
        merged = {str(c.get("ilid")): c for c in previous_index.get("cities", [])}
        merged.update({str(r.get("ilid")): r for r in results})
        all_cities = sorted(merged.values(), key=lambda x: int(x["ilid"]) if str(x.get("ilid", "")).isdigit() else 999)

    troubled_entries = [c for c in all_cities if c.get("refresh_state") in ("partial", "failed")]
    all_failed = full_scan and troubled_entries and all(c.get("refresh_state") == "failed" for c in all_cities if not c.get("excluded"))
    refresh_state = "failed" if all_failed else "partial" if troubled_entries else "success"
    # Yalnızca eksiksiz bir tam tarama "güncellendi" zamanını ilerletir
    last_success = now if full_scan and refresh_state == "success" else (
        previous_index.get("last_success_at") or previous_index.get("updated_at"))
    master_payload = {
        "updated_at": last_success,
        "last_attempt_at": now,
        "last_success_at": last_success,
        "last_scan_at": now if full_scan else (previous_index.get("last_scan_at") or previous_index.get("updated_at")),
        "refresh_state": refresh_state,
        "total_cities": len(all_cities),
        "active_cities": sum(1 for c in all_cities if c.get("matches_count", 0) or c.get("standings_count", 0)),
        "total_matches": sum(c.get("matches_count", 0) for c in all_cities),
        "cities": all_cities,
    }

    atomic_write_json(CITIES_INDEX_JSON, master_payload, ensure_ascii=False, indent=2, min_keys=["cities"])

    # A scan attempt must not make a failed/cached city's data appear fresh.
    attempted = [c for c in results if not c.get("excluded")]
    troubled = [c for c in attempted if c.get("fetch_status") in ("cached", "failed")]
    if troubled and len(troubled) == len(attempted) and not any(c.get("incomplete") for c in troubled):
        outcome = "failure"
    elif troubled:
        outcome = "partial"
    else:
        outcome = "success"
    record_scan_status(status_path, outcome,
                       [{"slug": c["slug"], "status": c["status"]} for c in results])

    validation_result = validate_city_index(master_payload)
    print_validation_summary("81 il", validation_result)

    print(f"  📊 Toplam Taranan İl   : {len(results)}")
    print(f"  ⭐ Aktif Fikstürü Olan : {active_match_count} İl")
    print(f"  🗂️ Etkin Veri Olan     : {active_city_count} İl")
    print(f"  🏐 Toplam Maç Sayısı   : {total_matches_all}")
    print(f"  📁 İndeks Dosyası      : {CITIES_INDEX_JSON.relative_to(BASE_DIR)}")
    print("-" * 80)
    
    active_list = [c for c in results if c["matches_count"] > 0 or c["standings_count"] > 0]
    if active_list:
        print("✅ AKTİF MAÇ BULUNAN İLLER:")
        for ac in active_list:
            print(f"  * [{int(ac['ilid']):02d}] {ac['name']:<14} : {ac['matches_count']} Maç | {ac['standings_count']} Puan Tablosu ({ac['status']})")
    print("=" * 80 + "\n")

    if troubled:
        print(f"⚠️ {len(troubled)} il güncellenemedi (eski veri korunur):")
        for c in troubled:
            print(f"  * {c.get('slug')}: {c.get('fetch_error')}")
            review = c.get("review")
            if review:
                for m in review["missing"]:
                    print(f"      eksik: {m['date']} {m['category']} — {m['home_team']} / {m['away_team']}")
                print(f"      inceledikten sonra: --city {c.get('slug')} --accept-shrink {review['fingerprint']} --reason \"...\"")
    if outcome == "failure":
        print("❌ Tarama başarısız: hiçbir il güncellenemedi. Senkronizasyonlar çalıştırılmadı.")
        return EXIT_FAILURE
    exit_code = EXIT_PARTIAL if outcome == "partial" else EXIT_SUCCESS

    if args.local_only:
        print("Yerel veri güncellemesi tamamlandı; Volleybox ve Supabase senkronizasyonları çalıştırılmadı.")
        return exit_code

    # Volleybox maç senkronizasyonunu otomatik çalıştır
    try:
        from scripts.sync_volleybox_matches import main as sync_vb_main
        old_argv = sys.argv
        sys.argv = [sys.argv[0]] + [a for a in sys.argv[1:] if a not in ("--force", "-f")]
        try:
            sync_vb_main()
        finally:
            sys.argv = old_argv
    except (Exception, SystemExit) as vb_ex:
        print(f"⚠️ Volleybox maç senkronizasyonu başarısız: {vb_ex}")
        exit_code = EXIT_PARTIAL

    if not args.push_supabase:
        print("Supabase'e yazılmadı (aktarım için --push-supabase).")
        return exit_code

    try:
        import subprocess
        print("🔄 Supabase veritabanı güncel JSON verileriyle senkronize ediliyor...")
        res_sb = subprocess.run(
            ["node", str(BASE_DIR / "scripts" / "import_json_to_supabase.mjs")],
            cwd=str(BASE_DIR),
            capture_output=True,
            text=True,
            timeout=120,
        )
        if res_sb.returncode != 0:
            print(f"❌ Supabase senkronizasyonu başarısız: {res_sb.stderr.strip()}")
            return EXIT_FAILURE
        print("✅ Supabase senkronizasyonu başarıyla tamamlandı!")
    except Exception as sb_ex:
        print(f"❌ Supabase senkronizasyonu çalıştırılamadı: {sb_ex}")
        return EXIT_FAILURE
    return exit_code

if __name__ == "__main__":
    sys.exit(main())
