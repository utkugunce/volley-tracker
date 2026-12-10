import championsData from "@/../data/champions.json";
import mappingsData from "@/../data/volleybox-mappings.json";
import { slugify } from "@/utils/slugify";
import { getVolleyboxMapping } from "@/utils/volleybox";

export interface PodiumTeam {
  rank: 1 | 2 | 3;
  team: string;
  teamSlug: string;
  teamUrl?: string;
  logoUrl?: string;
}

export interface ChampionEntry {
  id: string;
  city: string;
  citySlug: string;
  category: string;
  leagueSlug: string;
  ageCategory: "U18" | "U16";
  season: string;
  tournamentName: string;
  tournamentUrl?: string;
  champion: string;
  championTeamSlug: string;
  championLogoUrl?: string;
  championVolleyboxUrl?: string;
  podium: PodiumTeam[];
}

interface RawPodiumTeam {
  rank: number;
  team: string;
  team_url?: string | null;
  logo_url?: string | null;
}

interface RawChampionRecord {
  city: string;
  city_slug: string;
  category: string;
  age_category: string;
  season: string;
  tournament_name?: string;
  tournament_url?: string;
  podium?: RawPodiumTeam[];
}

interface RawLeagueMapping {
  internal_name: string;
  city: string;
  city_slug: string;
  age_category?: string;
  season?: string;
  volleybox_url?: string;
  matched_as?: string;
  status_override?: string;
  champion?: string;
}

function resolveTeamInfo(
  teamName: string,
  category: string,
  city: string,
  rawUrl?: string | null,
  rawLogo?: string | null
) {
  const mapped = getVolleyboxMapping(teamName, category, undefined, city);
  return {
    teamSlug: slugify(teamName),
    teamUrl: rawUrl || mapped?.volleybox_url || undefined,
    logoUrl: mapped?.local_logo || rawLogo || mapped?.logo_url || undefined,
  };
}

function buildAllEntries(): ChampionEntry[] {
  const byKey = new Map<string, ChampionEntry>();
  const rawRecords = (
    (championsData as { champions?: RawChampionRecord[] }).champions || []
  );

  for (const rec of rawRecords) {
    const ageCategory: "U18" | "U16" =
      rec.age_category === "U16" ? "U16" : "U18";
    const season = rec.season || "2026/27";
    const key = `${rec.city_slug}::${ageCategory}::${season}`;
    const rawPodium = (rec.podium || [])
      .filter((p) => p.team && (p.rank === 1 || p.rank === 2 || p.rank === 3))
      .sort((a, b) => a.rank - b.rank);

    if (rawPodium.length === 0) continue;

    const podium: PodiumTeam[] = rawPodium.map((p) => {
      const info = resolveTeamInfo(
        p.team,
        rec.category,
        rec.city,
        p.team_url,
        p.logo_url
      );
      return {
        rank: p.rank as 1 | 2 | 3,
        team: p.team,
        teamSlug: info.teamSlug,
        teamUrl: info.teamUrl,
        logoUrl: info.logoUrl,
      };
    });

    const first = podium[0];
    const existing = byKey.get(key);
    if (existing && existing.podium.length >= podium.length) {
      continue;
    }

    byKey.set(key, {
      id: `${rec.city_slug}-${ageCategory.toLowerCase()}-${season.replace("/", "-")}`,
      city: rec.city,
      citySlug: rec.city_slug,
      category: rec.category,
      leagueSlug: slugify(rec.category),
      ageCategory,
      season,
      tournamentName: rec.tournament_name || `${rec.city} ${ageCategory}`,
      tournamentUrl: rec.tournament_url || undefined,
      champion: first.team,
      championTeamSlug: first.teamSlug,
      championLogoUrl: first.logoUrl,
      championVolleyboxUrl: first.teamUrl,
      podium,
    });
  }

  const leagues = (
    (mappingsData as { leagues?: RawLeagueMapping[] }).leagues || []
  );
  for (const league of leagues) {
    if (!league.champion) continue;
    const ageCategory: "U18" | "U16" =
      league.age_category === "U16" ? "U16" : "U18";
    const season = league.season || "2026/27";
    const key = `${league.city_slug}::${ageCategory}::${season}`;
    if (byKey.has(key)) continue;

    const info = resolveTeamInfo(
      league.champion,
      league.internal_name,
      league.city
    );
    byKey.set(key, {
      id: `${league.city_slug}-${ageCategory.toLowerCase()}-${season.replace("/", "-")}`,
      city: league.city,
      citySlug: league.city_slug,
      category: league.internal_name,
      leagueSlug: slugify(league.internal_name),
      ageCategory,
      season,
      tournamentName:
        league.matched_as || `${league.city} ${ageCategory} ${season}`,
      tournamentUrl: league.volleybox_url || undefined,
      champion: league.champion,
      championTeamSlug: info.teamSlug,
      championLogoUrl: info.logoUrl,
      championVolleyboxUrl: info.teamUrl,
      podium: [
        {
          rank: 1,
          team: league.champion,
          teamSlug: info.teamSlug,
          teamUrl: info.teamUrl,
          logoUrl: info.logoUrl,
        },
      ],
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const seasonCmp = b.season.localeCompare(a.season);
    if (seasonCmp !== 0) return seasonCmp;
    const cityCmp = a.city.localeCompare(b.city, "tr");
    if (cityCmp !== 0) return cityCmp;
    return a.ageCategory === b.ageCategory
      ? 0
      : a.ageCategory === "U18"
        ? -1
        : 1;
  });
}

export function getChampionSeasons(): string[] {
  const seasons = new Set<string>();
  for (const entry of buildAllEntries()) {
    seasons.add(entry.season);
  }
  return Array.from(seasons).sort((a, b) => b.localeCompare(a));
}

export function getConfirmedChampions(options?: {
  citySlug?: string;
  ageCategory?: "U18" | "U16" | "all";
  season?: string | "all";
}): ChampionEntry[] {
  const citySlug = options?.citySlug;
  const ageCategory = options?.ageCategory || "all";
  const season = options?.season || "all";

  return buildAllEntries().filter((entry) => {
    if (citySlug && citySlug !== "all" && entry.citySlug !== citySlug) {
      return false;
    }
    if (ageCategory !== "all" && entry.ageCategory !== ageCategory) {
      return false;
    }
    if (season !== "all" && entry.season !== season) {
      return false;
    }
    return true;
  });
}
