#!/usr/bin/env python3
"""
Volleybox'tan biten 2026/27 liglerinin ve geçmiş sezonların (2025/26, 2024/25 vb.)
ilk 3 sıralama (podyum) bilgilerini çeker ve data/champions.json dosyasına kaydeder.
Hız sınırı (429/403/1015) algılandığında ilerlemeyi kaydedip güvenli biçimde durur.
"""

import argparse
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.sync_volleybox_matches import get_cffi_client  # noqa: E402

MAPPINGS_FILE = ROOT / "data" / "volleybox-mappings.json"
CHAMPIONS_FILE = ROOT / "data" / "champions.json"


def normalize_vb_url(url: str) -> str:
    return (url or "").strip().replace("https://women.volleybox.net/tr/", "https://women.volleybox.net/").rstrip("/")


def parse_tournament_standings_and_editions(html: str) -> Tuple[List[Dict[str, Any]], List[Tuple[str, str]]]:
    """Volleybox turnuva sayfasından ilk 3 takımı ve geçmiş sezon linklerini ayıklar."""
    soup = BeautifulSoup(html, "html.parser")
    podium: List[Dict[str, Any]] = []

    for sec in soup.select("section.new_box"):
        h2 = sec.find("h2")
        if not h2:
            continue
        h2_text = h2.get_text(" ", strip=True)
        if "Sıralama" not in h2_text and "Standing" not in h2_text:
            continue
        ol = sec.find("ol", class_="items_list")
        if not ol:
            continue
        for rank, li in enumerate(ol.find_all("li", recursive=False)[:3], 1):
            team_name = ""
            team_url = ""
            for a in li.select("a[href*='-t']"):
                txt = " ".join(a.get_text(" ", strip=True).split())
                if txt:
                    team_name = txt
                    team_url = normalize_vb_url(a.get("href", ""))
                    break
            if not team_name:
                continue
            img = li.select_one("img")
            logo_url = None
            if img:
                candidate = img.get("data-src") or img.get("src") or ""
                if candidate and not candidate.startswith("data:"):
                    logo_url = candidate
            podium.append({
                "rank": rank,
                "team": team_name,
                "team_url": team_url or None,
                "logo_url": logo_url,
            })
        if podium:
            break

    editions: List[Tuple[str, str]] = []
    seen_ed = set()
    for a in soup.select("a[href*='-o']"):
        txt = " ".join(a.get_text(" ", strip=True).split())
        m = re.match(r"^(?:«|<<|»|>>)?\s*(20\d{2}/\d{2})$", txt)
        if m:
            season = m.group(1)
            href = normalize_vb_url(a.get("href", ""))
            if href and (season, href) not in seen_ed:
                seen_ed.add((season, href))
                editions.append((season, href))

    return podium, editions


def main() -> None:
    parser = argparse.ArgumentParser(description="Volleybox ilk 3 podyum çekici")
    parser.add_argument("--limit", type=int, default=40, help="Tek çalıştırmada en fazla kaç yeni turnuva sayfası çekilsin")
    parser.add_argument("--max-depth", type=int, default=2, help="Kaç geçmiş sezona kadar takip edilsin (varsayılan: 2 -> 2025/26, 2024/25)")
    parser.add_argument("--delay", type=float, default=2.2, help="İstekler arası bekleme süresi (sn)")
    parser.add_argument("--refresh", action="store_true", help="Önceden çekilmiş kayıtları da yeniden çek")
    args = parser.parse_args()

    vb = json.loads(MAPPINGS_FILE.read_text(encoding="utf-8"))
    leagues = vb.get("leagues", [])

    existing_records: List[Dict[str, Any]] = []
    if CHAMPIONS_FILE.exists():
        try:
            existing_records = json.loads(CHAMPIONS_FILE.read_text(encoding="utf-8")).get("champions", [])
        except Exception:
            existing_records = []

    by_key: Dict[str, Dict[str, Any]] = {}
    for rec in existing_records:
        k = f"{rec.get('city_slug')}::{rec.get('age_category')}::{rec.get('season')}::{normalize_vb_url(rec.get('tournament_url', ''))}"
        by_key[k] = rec

    # Tohum kuyruk: (city, city_slug, category, age_category, season, tournament_name, tournament_url, depth)
    queue: List[Tuple[str, str, str, str, str, str, str, int]] = []
    seen_seed = set()

    for lg in leagues:
        url = normalize_vb_url(lg.get("volleybox_url", ""))
        if not url:
            continue
        city = (lg.get("city") or "").strip()
        city_slug = (lg.get("city_slug") or "").strip().lower()
        cat = (lg.get("internal_name") or "").strip()
        age = "U16" if (lg.get("age_category") == "U16" or "yıldız" in cat.lower()) else "U18"
        season = (lg.get("season") or "2026/27").strip()
        is_finished_26_27 = season == "2026/27" and (lg.get("status_override") == "finished" or bool((lg.get("champion") or "").strip()))
        is_past = season != "2026/27"
        if not (is_finished_26_27 or is_past):
            # Devam eden 2026/27 liglerinin bile geçmiş sezon (2025/26) linkini bulmak için 15 geçmiş lig zaten var;
            # ayrıca diğer 2026/27 liglerinin geçmiş sezonunu da keşfedebilmek için kuyruğa düşük öncelikle ekleyebiliriz.
            continue
        dedupe = f"{city_slug}::{age}::{season}::{url}"
        if dedupe in seen_seed:
            continue
        seen_seed.add(dedupe)
        queue.append((city, city_slug, cat, age, season, lg.get("matched_as") or f"{city} Süper Ligi {age}", url, 0))

    # Ayrıca 2025/26 kaydı olmayan iller için 2026/27 aktif liglerini de düşük öncelikle ekle (yalnızca geçmiş sezonları keşfetmek için)
    for lg in leagues:
        url = normalize_vb_url(lg.get("volleybox_url", ""))
        if not url or lg.get("season") != "2026/27":
            continue
        city = (lg.get("city") or "").strip()
        city_slug = (lg.get("city_slug") or "").strip().lower()
        cat = (lg.get("internal_name") or "").strip()
        age = "U16" if (lg.get("age_category") == "U16" or "yıldız" in cat.lower()) else "U18"
        dedupe = f"{city_slug}::{age}::2026/27::{url}"
        if dedupe not in seen_seed:
            seen_seed.add(dedupe)
            queue.append((city, city_slug, cat, age, "2026/27", lg.get("matched_as") or "", url, 0))

    client = get_cffi_client("safari17_0", use_ca_bundle=False)
    fetched_count = 0
    rate_limited = False
    visited_urls = set()

    i = 0
    while i < len(queue) and fetched_count < args.limit and not rate_limited:
        city, city_slug, cat, age, season, t_name, url, depth = queue[i]
        i += 1

        if url in visited_urls:
            continue
        visited_urls.add(url)

        key = f"{city_slug}::{age}::{season}::{url}"
        cached = by_key.get(key)
        if cached and not args.refresh and len(cached.get("podium", [])) >= 1:
            # Önbellekte zaten varsa yalnızca geçmiş sezonları varsa keşfetmeye gerek yok
            continue

        # Sadece bitmiş 2026/27 veya geçmiş sezonlar (2025/26, 2024/25 vb.) podyum olarak kaydedilir;
        # devam eden 2026/27 ligleri yalnızca geçmiş sezon linklerini keşfetmek için okunur.
        is_finished_26_27 = any(
            (lg.get("status_override") == "finished" or bool((lg.get("champion") or "").strip()))
            and normalize_vb_url(lg.get("volleybox_url", "")) == url
            for lg in leagues
        )
        should_save_podium = (season < "2026/27") or is_finished_26_27

        try:
            vb_tr_url = url.replace("https://women.volleybox.net/", "https://women.volleybox.net/tr/")
            resp = client.get(vb_tr_url, timeout=15.0)
            fetched_count += 1
            if resp.status_code in (429, 403) or "error 1015" in (resp.text or "").lower():
                print(f"[UYARI] Hız sınırı ({resp.status_code}) algılandı ({url.split('/')[-1]}). İlerleme kaydedilip durduruluyor.")
                rate_limited = True
                break
            if resp.status_code != 200:
                print(f"[ATLANDI] {city} {age} {season}: HTTP {resp.status_code}")
                time.sleep(args.delay)
                continue

            podium, editions = parse_tournament_standings_and_editions(resp.text)
            if podium and should_save_podium:
                by_key[key] = {
                    "city": city,
                    "city_slug": city_slug,
                    "category": cat,
                    "age_category": age,
                    "season": season,
                    "tournament_name": t_name or f"{city} Süper Ligi {age} {season}",
                    "tournament_url": url,
                    "podium": podium,
                }
                print(f"[OK] {city} {age} {season}: 1.{podium[0]['team']}" + (f", 2.{podium[1]['team']}" if len(podium) > 1 else "") + (f", 3.{podium[2]['team']}" if len(podium) > 2 else ""))
            elif should_save_podium:
                print(f"[BOŞ] {city} {age} {season}: Sıralama yok")
            else:
                print(f"[KEŞİF] {city} {age} {season} devam ediyor -> {len(editions)} geçmiş/diğer sezon bulundu")

            if depth < args.max_depth:
                for ed_season, ed_url in editions:
                    if ed_season < "2026/27" and ed_url not in visited_urls:
                        ed_key = f"{city_slug}::{age}::{ed_season}::{ed_url}"
                        if ed_key not in by_key or args.refresh:
                            queue.append((city, city_slug, cat, age, ed_season, f"{city} Süper Ligi {age} {ed_season}", ed_url, depth + 1))

            time.sleep(args.delay)
        except Exception as ex:
            print(f"[HATA] {city} {age} {season}: {ex}")
            time.sleep(args.delay)

    client.close()

    # Çıktıyı sırala: en yeni sezon üstte, sonra il adı, sonra yaş kategorisi
    final_list = sorted(
        by_key.values(),
        key=lambda x: (-int(x.get("season", "0000")[:4]), x.get("city", ""), x.get("age_category", "")),
    )

    out_payload = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "total": len(final_list),
        "champions": final_list,
    }
    CHAMPIONS_FILE.write_text(json.dumps(out_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nToplam {len(final_list)} sezon/lig podyumu kaydedildi -> {CHAMPIONS_FILE}")


if __name__ == "__main__":
    main()
