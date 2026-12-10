import mappingsJson from "../../data/volleybox-mappings.json";
import type { VolleyboxMappingsFile } from "@/types/fixture";
import { getVolleyboxMapping } from "./volleybox";
import { slugify } from "./slugify";

export interface ChampionEntry {
  city: string;
  citySlug: string;
  category: string;
  ageCategory: "U18" | "U16";
  season: string;
  champion: string;
  championSlug: string;
  championLogoUrl: string | null;
  championUrl: string | null;
  tournamentName: string;
  tournamentUrl: string | null;
  leagueHref: string;
}

/**
 * 2026/27 sezonunda şampiyonu kesinleşmiş illeri ve kategorileri döndürür.
 * Aynı Volleybox turnuvasına işaret eden mükerrer lig kayıtlarını tekilleştirir.
 */
export function getConfirmedChampions(options?: {
  citySlug?: string;
  ageCategory?: "all" | "U18" | "U16";
}): ChampionEntry[] {
  const data = mappingsJson as unknown as VolleyboxMappingsFile;
  const leagues = data.leagues || [];
  const byKey = new Map<string, ChampionEntry>();

  for (const lg of leagues) {
    const champion = lg.champion?.trim();
    if (!champion) continue;
    if (lg.season && lg.season !== "2026/27") continue;

    const city = (lg.city || "").trim();
    const citySlug = (lg.city_slug || slugify(city)).toLowerCase();
    if (!city || !citySlug) continue;

    const ageCategory: "U18" | "U16" =
      lg.age_category === "U16" || lg.internal_name.toLowerCase().includes("yıldız")
        ? "U16"
        : "U18";

    const dedupeKey = `${citySlug}::${ageCategory}::${(lg.volleybox_url || lg.matched_as).toLowerCase()}`;
    const existing = byKey.get(dedupeKey);
    const isSuper = lg.internal_name.toLowerCase().includes("süper");

    if (existing && !isSuper) {
      continue;
    }

    const teamMapping = getVolleyboxMapping(champion, lg.internal_name, undefined, city);
    const championSlug = slugify(champion);
    const leagueSlug = slugify(lg.internal_name);

    byKey.set(dedupeKey, {
      city,
      citySlug,
      category: lg.internal_name,
      ageCategory,
      season: lg.season || "2026/27",
      champion,
      championSlug,
      championLogoUrl: teamMapping?.local_logo || teamMapping?.logo_url || null,
      championUrl: teamMapping?.volleybox_url || null,
      tournamentName: lg.matched_as,
      tournamentUrl: lg.volleybox_url || null,
      leagueHref: `/lig/${citySlug}/${leagueSlug}`,
    });
  }

  let list = Array.from(byKey.values());

  const targetCity = options?.citySlug?.trim().toLowerCase();
  if (targetCity && targetCity !== "all" && targetCity !== "tüm iller") {
    list = list.filter((item) => item.citySlug === targetCity);
  }

  if (options?.ageCategory && options.ageCategory !== "all") {
    list = list.filter((item) => item.ageCategory === options.ageCategory);
  }

  list.sort((a, b) => {
    const cityCmp = a.city.localeCompare(b.city, "tr-TR");
    if (cityCmp !== 0) return cityCmp;
    return a.ageCategory.localeCompare(b.ageCategory);
  });

  return list;
}
