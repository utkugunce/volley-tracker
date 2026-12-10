#!/usr/bin/env python3
"""
Volleybox Excel (.xlsx) Toplu Maç Aktarım Üreticisi.

Volleybox'ın resmi Excel şablonuna ("Matches" sayfası, en fazla 200 maç/dosya)
uygun .xlsx dosyaları üretir:
  Gender | Date | Time | Tournament | Round | Home team | Away team | Home sets | Away sets | Arena

Kullanım:
  python scripts/export_volleybox_excel.py
  python scripts/export_volleybox_excel.py --city ankara
  python scripts/export_volleybox_excel.py --out data/exports --include-unmapped
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from openpyxl import Workbook

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
CITIES_DIR = DATA_DIR / "cities"
DEFAULT_OUT_DIR = DATA_DIR / "exports"
MAX_MATCHES_PER_FILE = 200

EXCEL_HEADERS = [
    "Gender",
    "Date",
    "Time",
    "Tournament",
    "Season",
    "Round",
    "Home team",
    "Away team",
    "Home sets",
    "Away sets",
    "Arena",
]

sys.path.insert(0, str(BASE_DIR / "scripts"))
from push_volleybox_matches import (  # noqa: E402
    build_team_alias_map,
    build_tournament_lookup,
    collect_unsynced_matches,
    normalize_name,
    resolve_team_for_match,
)

MAPPINGS_FILE = DATA_DIR / "volleybox-mappings.json"


def load_mappings() -> Tuple[Dict[str, Any], Dict[str, set]]:
    with open(MAPPINGS_FILE, "r", encoding="utf-8") as f:
        mappings_data = json.load(f)
    return mappings_data, build_team_alias_map(mappings_data)


def build_tournament_name_lookup(mappings_data: Dict[str, Any]) -> Dict[str, str]:
    """
    data/volleybox-mappings.json içindeki leagues listesinden
    volleybox_url -> sezon eki temizlenmiş turnuva adı eşlemesi üretir.
    Örn: "İstanbul Süper Ligi U18 2026/27" -> "İstanbul Süper Ligi U18".
    """
    url_to_name: Dict[str, str] = {}
    for lg in mappings_data.get("leagues", []):
        url = (lg.get("volleybox_url") or "").strip()
        matched_as = (lg.get("matched_as") or "").strip()
        if not url or not matched_as:
            continue
        clean_name = re.sub(r"\s+20\d{2}/\d{2}$", "", matched_as).strip()
        url_to_name.setdefault(url, clean_name)
    return url_to_name


def build_tournament_season_lookup(mappings_data: Dict[str, Any]) -> Dict[str, str]:
    """volleybox_url -> sezon (örn. "2026/27") eşlemesi üretir."""
    url_to_season: Dict[str, str] = {}
    for lg in mappings_data.get("leagues", []):
        url = (lg.get("volleybox_url") or "").strip()
        if not url:
            continue
        season = (lg.get("season") or "").strip()
        if not season:
            m = re.search(r"(20\d{2}/\d{2})$", (lg.get("matched_as") or "").strip())
            season = m.group(1) if m else "2026/27"
        url_to_season.setdefault(url, season)
    return url_to_season


def build_arena_lookup(data_dir: Path = DATA_DIR) -> Tuple[Dict[Tuple[str, str], str], Dict[str, str]]:
    """
    Halihazırda Volleybox ile senkronize olmuş tüm maçlardan
    (city_norm, hall_norm) -> en sık kullanılan vb_hall ve global hall_norm -> vb_hall haritası çıkarır.
    """
    city_hall_counts: Dict[Tuple[str, str], Counter] = {}
    global_hall_counts: Dict[str, Counter] = {}

    cities_dir = data_dir / "cities"
    files: List[Path] = sorted(cities_dir.glob("*.json")) if cities_dir.exists() else []
    for extra in ("fixtures.json", "kadinlar_2_lig.json", "kadinlar_1_lig.json", "sultanlar_ligi.json"):
        ep = data_dir / extra
        if ep.exists():
            files.append(ep)

    for fp in files:
        try:
            with open(fp, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            continue
        default_city = normalize_name(data.get("city") or fp.stem)
        for m in data.get("matches", []):
            vb = m.get("volleybox") or {}
            vb_hall = str(vb.get("vb_hall") or "").strip()
            raw_hall = str(m.get("hall") or "").strip()
            if not vb_hall or not raw_hall:
                continue
            m_city = normalize_name(m.get("city") or default_city)
            h_norm = normalize_name(raw_hall)
            if not h_norm:
                continue
            city_hall_counts.setdefault((m_city, h_norm), Counter())[vb_hall] += 1
            global_hall_counts.setdefault(h_norm, Counter())[vb_hall] += 1

    city_map = {k: cnt.most_common(1)[0][0] for k, cnt in city_hall_counts.items()}
    global_map = {k: cnt.most_common(1)[0][0] for k, cnt in global_hall_counts.items()}
    return city_map, global_map


ARENA_NAME_OVERRIDES: Dict[str, str] = {
    "ahmetaytar": "Ahmet Aytar Spor Salonu",
    "ahmet aytar": "Ahmet Aytar Spor Salonu",
}


def resolve_arena_name(
    raw_hall: str,
    city: str,
    city_arena_map: Dict[Tuple[str, str], str],
    global_arena_map: Dict[str, str],
) -> str:
    clean = (raw_hall or "").strip()
    if not clean:
        return ""
    h_norm = normalize_name(clean)
    c_norm = normalize_name(city)
    if (c_norm, h_norm) in city_arena_map:
        return city_arena_map[(c_norm, h_norm)]
    if h_norm in global_arena_map:
        return global_arena_map[h_norm]
    if h_norm in ARENA_NAME_OVERRIDES:
        return ARENA_NAME_OVERRIDES[h_norm]
    return clean


def _vb_ordinal(n: int) -> str:
    """Volleybox Round şablonundaki birebir sıra ekleri (12nd ve 13rd dahil!)."""
    if n == 12:
        return "12nd"
    if n == 13:
        return "13rd"
    last = n % 10
    if n % 100 in (11, 12, 13):
        return f"{n}th"
    if last == 1:
        return f"{n}st"
    if last == 2:
        return f"{n}nd"
    if last == 3:
        return f"{n}rd"
    return f"{n}th"


def map_group_to_volleybox_round(
    group: str,
    category: str = "",
    is_single_group: bool = False,
    is_third_place: bool = False,
    is_single_match_group: bool = False,
    city: str = "",
) -> str:
    """
    TVF grup/aşama bilgisini Volleybox Excel şablonundaki resmi Round adına dönüştürür.
    """
    if is_third_place:
        return "3rd place match"

    raw_grp = (group or "").strip()
    grp_lower = raw_grp.replace("İ", "i").replace("I", "ı").lower()
    cat_lower = (category or "").replace("İ", "i").replace("I", "ı").lower()

    # 1. Haftalık profesyonel/normal sezon turları (ör. "12. Hafta")
    m_week = re.search(r"\b(\d+)\s*\.?\s*(?:hafta|round)\b", grp_lower)
    if m_week and ("sultanlar" in cat_lower or "kadınlar" in cat_lower or "kadinlar" in cat_lower or "hafta" in grp_lower):
        week_num = int(m_week.group(1))
        return f"regular season - {_vb_ordinal(week_num)} round"

    # 2a. Çeyrek Final
    if re.search(r"(?:[çc]eyrek\s*final|quarter[\s\-]*final|[çc]\.\s*final)", grp_lower):
        m_letter = re.search(r"\b([a-e])\b(?:\s*grub[uı]?)?$", grp_lower) or re.search(r"\b([a-e])\s+grub", grp_lower)
        if m_letter:
            return f"Quarter Final - Group {m_letter.group(1).upper()}"
        m_num = re.search(r"\b(\d+)\s*\.?\s*(?:grup)?", grp_lower)
        if m_num:
            return f"Quarter Final - Group {m_num.group(1)}"
        return "Quarter Final"

    # 2. Yarı Final
    if re.search(r"\b(?:yar[ıi]\s*final|semi[\s\-]*final)\b", grp_lower):
        city_lower = (city or "").replace("İ", "i").replace("I", "ı").lower()
        if "bursa" in city_lower and "yıldız" in cat_lower:
            m_bursa = re.search(r"\b([fg])\b(?:\s*grub[uı]?)?$", grp_lower) or re.search(r"\b([fg])\s+grub", grp_lower)
            if m_bursa:
                return "Semi Final - Group A" if m_bursa.group(1) == "f" else "Semi Final - Group B"
        if "bursa" in city_lower and ("genç" in cat_lower or "genc" in cat_lower):
            m_bursa = re.search(r"\b([ef])\b(?:\s*grub[uı]?)?$", grp_lower) or re.search(r"\b([ef])\s+grub", grp_lower)
            if m_bursa:
                return "Semi Final - Group A" if m_bursa.group(1) == "e" else "Semi Final - Group B"
        m_letter = re.search(r"\b([a-e])\b(?:\s*grub[uı]?)?$", grp_lower) or re.search(r"\b([a-e])\s+grub", grp_lower)
        if m_letter:
            return f"Semi Final - Group {m_letter.group(1).upper()}"
        m_num = re.search(r"\b([1-4])\s*\.?\s*(?:grup)?", grp_lower)
        if m_num:
            return f"Semi Final - Group {m_num.group(1)}"
        return "Semi Final"

    # 3. 3.lük
    if re.search(r"\b(?:3\.?\s*l[üu]k|3\s*[\-/]\s*4|third\s*place|[üu][çc][üu]nc[üu]l[üu]k)\b", grp_lower):
        return "3rd place match"

    # 4. Final
    if re.search(r"\bfinal\b", grp_lower):
        m_letter = re.search(r"\b([a-e])\s*\.?\s*(?:grup)?", grp_lower)
        if m_letter and m_letter.group(1).upper() in ("A", "B", "E"):
            return f"Final - Group {m_letter.group(1).upper()}"
        m_num = re.search(r"\b(\d+)\s*\.?\s*grup", grp_lower)
        if m_num:
            return f"Final - Group {m_num.group(1)}"
        if is_single_match_group:
            return "final"
        if "grup" in grp_lower or "grub" in grp_lower or "round" in grp_lower:
            return "Final Round"
        return "final"

    # 5. Play-Off
    if re.search(r"play[\s\-]*off", grp_lower):
        m_letter = re.search(r"\b([a-p])\s*\.?\s*(?:grup)?", grp_lower)
        if m_letter:
            return f"Playoff Group {m_letter.group(1).upper()}"
        return "Play-Off"

    # 5b. Klasman
    if re.search(r"\bklasman\b", grp_lower):
        m_letter = re.search(r"\b([a-x])\b(?:\s*grub[uı]?)?$", grp_lower) or re.search(r"\b([a-x])\s+grub", grp_lower)
        if m_letter:
            return f"Classification - Group {m_letter.group(1).upper()}"
        m_num = re.search(r"\b(\d+)\s*\.?\s*(?:grup)?", grp_lower)
        if m_num:
            return f"Classification - Group {m_num.group(1)}"
        return "Classification"

    # 6. Tek gruplu il turnuvaları
    if is_single_group or not raw_grp or grp_lower in ("gruplar", "tek grup", "normal sezon"):
        return "1st round"

    # 7. Harfli gruplar (A Grubu .. X Grubu, A Grb., Samandağ D Grb.)
    m_grp_letter = (
        re.match(r"^([a-x])\s*(?:grubu?|grup|grb\.?|gr\.?)?$", grp_lower)
        or re.search(r"\b([a-x])\s+(?:grubu?|grup|grb\.?|gr\.?)(?:\s|$|\.)", grp_lower)
    )
    if m_grp_letter:
        return f"Group {m_grp_letter.group(1).upper()}"

    # 8. Numaralı gruplar (1. Grup .. 64. Grup)
    m_grp_num = re.match(r"^(\d+)\s*\.?\s*(?:grup|grubu)?$", grp_lower)
    if m_grp_num:
        num = int(m_grp_num.group(1))
        if 1 <= num <= 64:
            return f"Group {num}"

    return "1st round"


def format_vb_time(raw_time: str) -> Optional[str]:
    """'19:00' -> '19:00:00'; bilinmiyorsa None."""
    t = (raw_time or "").strip()
    if not t or t in ("--:--", "TBD", "-"):
        return None
    if re.match(r"^\d{1,2}:\d{2}$", t):
        hh, mm = t.split(":")
        return f"{int(hh):02d}:{int(mm):02d}:00"
    if re.match(r"^\d{1,2}:\d{2}:\d{2}$", t):
        hh, mm, ss = t.split(":")
        return f"{int(hh):02d}:{int(mm):02d}:{int(ss):02d}"
    return None


def build_excel_rows(
    city_filter: Optional[str] = None,
    include_unmapped: bool = False,
) -> Tuple[List[List[Any]], List[Dict[str, str]]]:
    """
    Volleybox Excel şablonu satırlarını ve atlanan/uyarı veren kayıtları döndürür.
    """
    mappings_data, team_alias_map = load_mappings()
    tourn_lookup = build_tournament_lookup(mappings_data)
    tourn_name_lookup = build_tournament_name_lookup(mappings_data)
    tourn_season_lookup = build_tournament_season_lookup(mappings_data)
    city_arena_map, global_arena_map = build_arena_lookup()
    by_tournament = collect_unsynced_matches(
        tourn_lookup,
        city_filter=city_filter,
        ignore_quarantine=False,
    )

    rows: List[List[Any]] = []
    skipped: List[Dict[str, str]] = []

    for t_url, items in by_tournament.items():
        tourn_name = tourn_name_lookup.get(t_url, "")
        tourn_season = tourn_season_lookup.get(t_url, "2026/27")
        if not tourn_name:
            for it in items:
                skipped.append({
                    "id": str(it.get("id") or ""),
                    "city": str(it.get("city") or ""),
                    "reason": f"Turnuva adı çözülemedi ({t_url})",
                })
            continue

        for it in items:
            cat = str(it.get("category") or "")
            c_lower = cat.lower()
            age_group = "u18" if ("genç" in c_lower or "genc" in c_lower or "u18" in c_lower) else (
                "u16" if ("yıldız" in c_lower or "yildiz" in c_lower or "u16" in c_lower) else ""
            )
            c_slug = str(it.get("city_slug") or it.get("city") or "")

            home_res = resolve_team_for_match(
                it.get("home_team", ""),
                team_alias_map,
                mappings_data=mappings_data,
                age_group=cat or age_group,
                city_slug=c_slug,
                direct_vb_id=it.get("home_vb_id"),
                direct_vb_name=it.get("home_vb_name"),
            )
            away_res = resolve_team_for_match(
                it.get("away_team", ""),
                team_alias_map,
                mappings_data=mappings_data,
                age_group=cat or age_group,
                city_slug=c_slug,
                direct_vb_id=it.get("away_vb_id"),
                direct_vb_name=it.get("away_vb_name"),
            )

            if (not home_res or not away_res) and not include_unmapped:
                missing_parts = []
                if not home_res:
                    missing_parts.append(f"Ev: {it.get('home_team')}")
                if not away_res:
                    missing_parts.append(f"Dep: {it.get('away_team')}")
                skipped.append({
                    "id": str(it.get("id") or ""),
                    "city": str(it.get("city") or ""),
                    "reason": f"Takım eşleşmesi eksik ({', '.join(missing_parts)})",
                })
                continue

            home_name = home_res["label"] if home_res else str(it.get("home_team") or "").strip()
            away_name = away_res["label"] if away_res else str(it.get("away_team") or "").strip()

            h_sets = it.get("home_sets", 0)
            a_sets = it.get("away_sets", 0)
            has_score = (h_sets > 0 or a_sets > 0)
            home_sets_cell: Optional[int] = int(h_sets) if has_score else None
            away_sets_cell: Optional[int] = int(a_sets) if has_score else None

            group_key = str(it.get("group") or "").strip().lower()
            is_single_match_group = sum(
                1 for other in items
                if str(other.get("category") or "") == cat
                and str(other.get("group") or "").strip().lower() == group_key
            ) == 1
            vb_round = map_group_to_volleybox_round(
                str(it.get("group") or ""),
                category=cat,
                is_single_group=bool(it.get("is_single_group")),
                is_third_place=bool(it.get("is_third_place")),
                is_single_match_group=is_single_match_group,
                city=str(it.get("city") or ""),
            )

            arena = resolve_arena_name(
                str(it.get("hall") or ""),
                str(it.get("city") or ""),
                city_arena_map,
                global_arena_map,
            )

            rows.append([
                "Women",
                str(it.get("date") or "").strip(),
                format_vb_time(str(it.get("time") or "")),
                tourn_name,
                tourn_season,
                vb_round,
                home_name,
                away_name,
                home_sets_cell,
                away_sets_cell,
                arena,
            ])

    # Tarih, saat ve turnuva adına göre düzenli sırala
    rows.sort(key=lambda r: (r[1] or "", r[2] or "", r[3] or "", r[6] or ""))
    return rows, skipped


def write_volleybox_excel_files(
    rows: List[List[Any]],
    out_dir: Path,
    base_name: Optional[str] = None,
    batch_size: int = MAX_MATCHES_PER_FILE,
) -> List[Path]:
    """
    Satırları en fazla batch_size (200) satırlık .xlsx dosyalarına böler ve diske yazar.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    if not rows:
        return []

    stamp = datetime.now().strftime("%Y-%m-%d")
    stem = base_name or f"volleybox_import_{stamp}"
    chunks = [rows[i : i + batch_size] for i in range(0, len(rows), batch_size)]
    written: List[Path] = []

    for idx, chunk in enumerate(chunks, 1):
        filename = f"{stem}.xlsx" if len(chunks) == 1 else f"{stem}_part{idx}.xlsx"
        target = out_dir / filename

        wb = Workbook()
        ws = wb.active
        ws.title = "Matches"
        ws.append(EXCEL_HEADERS)
        for row in chunk:
            ws.append(row)

        wb.save(target)
        written.append(target)

    return written


def main() -> int:
    parser = argparse.ArgumentParser(description="Volleybox Excel (.xlsx) maç aktarım dosyaları üretir.")
    parser.add_argument("--city", default=None, help="Sadece belirli bir ili veya profesyonel ligi dışa aktar")
    parser.add_argument("--out", default=str(DEFAULT_OUT_DIR), help="Çıktı klasörü (varsayılan: data/exports)")
    parser.add_argument("--include-unmapped", action="store_true", help="Volleybox takım eşleşmesi olmayan maçları da dahil et")
    args = parser.parse_args()

    rows, skipped = build_excel_rows(
        city_filter=args.city,
        include_unmapped=args.include_unmapped,
    )

    out_dir = Path(args.out)
    city_tag = f"_{re.sub(r'[^a-z0-9_-]', '', args.city.lower())}" if args.city else ""
    base_name = f"volleybox_import{city_tag}_{datetime.now().strftime('%Y-%m-%d')}"
    written = write_volleybox_excel_files(rows, out_dir, base_name=base_name)

    print(f"Toplam hazır satır: {len(rows)}")
    print(f"Atlanan kayıt: {len(skipped)}")
    for s in skipped[:15]:
        print(f"  - [{s['city']}] {s['id']}: {s['reason']}")
    if len(skipped) > 15:
        print(f"  ... ve {len(skipped) - 15} adet daha")

    if written:
        print("Üretilen .xlsx dosyaları:")
        for p in written:
            print(f"  -> {p}")
    else:
        print("Dışa aktarılacak bekleyen maç bulunamadı.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
