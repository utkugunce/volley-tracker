import type { Match, StandingItem } from "@/types/fixture";
import { isPastUnscoredMatch, isUnannouncedHall } from "@/utils/dashboardFilters";
import { getMatchForfeitInfo } from "@/utils/forfeit";
import { isMatchScored } from "@/utils/matchScoring";
import { sameGroup } from "@/utils/standingsForm";
import { parseStandingKey } from "@/utils/standingsParsing";
import { trIncludes, trLower, trNormalize } from "@/utils/turkishLocale";
import { getVolleyboxLeagueMapping, getVolleyboxMapping } from "@/utils/volleybox";
import type { XlsxCellValue } from "@/utils/xlsxWriter";
import hallMappingsRaw from "../../data/hall-mappings.json";

const HALL_MAPPINGS: Record<string, string> = hallMappingsRaw;
const BRACKET_RESULT_RE = /^(?:(?:super\s*lig|mac|eslesme)\s+)?\d+(?:\s*[-–/]\s*\d+)*\s+(?:galibi|maglubu)$/;
const BRACKET_SEED_RE = /^super\s*lig\s+\d+\s*\.\s*si$/;

export type VolleyboxQueueTab =
  | "missing_scores"
  | "discrepancies"
  | "time_announced"
  | "unsynced"
  | "unmapped_teams"
  | "standings_anomalies";

export interface UnmappedTeamItem {
  key: string;
  teamName: string;
  city: string;
  category: string;
  matchCount: number;
  volleyboxSearchUrl: string;
  leagueVolleyboxUrl: string | null;
}

export interface StandingsAnomalyTeamDiff {
  team: string;
  tvfPlayed: number;
  calcPlayed: number;
  tvfWon: number;
  calcWon: number;
  tvfPoints: number;
  calcPoints: number;
}

export interface StandingsAnomalyItem {
  groupKey: string;
  city: string;
  category: string;
  forfeitMatchCount: number;
  discrepancyTeams: StandingsAnomalyTeamDiff[];
}

export interface VolleyboxWorkbenchCounts {
  missingScores: number;
  discrepancies: number;
  timeAnnounced: number;
  unsynced: number;
  unmappedTeams: number;
  standingsAnomalies: number;
  totalActionable: number;
  totalValidMatches: number;
  syncedMatches: number;
  syncPercent: number;
}

export interface VolleyboxWorkbenchData {
  missingScores: Match[];
  discrepancies: Match[];
  timeAnnounced: Match[];
  unsynced: Match[];
  unmappedTeams: UnmappedTeamItem[];
  standingsAnomalies: StandingsAnomalyItem[];
  counts: VolleyboxWorkbenchCounts;
}

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Converts a Volleybox tournament URL to its editable `/tr/<slug>/matches` tab URL. */
export function toVolleyboxMatchesUrl(url?: string | null): string | null {
  if (!url || !url.trim()) return null;
  let clean = url.trim().replace(/\/+$/, "");
  if (clean.startsWith("https://women.volleybox.net/") && !clean.includes("/tr/")) {
    clean = clean.replace("https://women.volleybox.net/", "https://women.volleybox.net/tr/");
  }
  if (!clean.endsWith("/matches")) {
    clean = `${clean}/matches`;
  }
  return clean;
}

/** Resolves the editable Volleybox tournament `/matches` tab URL for a TVF league/city pair. */
export function getVolleyboxTournamentMatchesUrl(category?: string, city?: string): string | null {
  if (!category || !category.trim()) return null;
  const mapping = getVolleyboxLeagueMapping(category, city);
  return toVolleyboxMatchesUrl(mapping?.volleybox_url);
}

const HALL_NOISE_WORDS = [
  "spor kompleksi",
  "voleybol salonu",
  "spor salonu",
  "kapalı spor salonu",
  "kapali spor salonu",
  "çok amaçlı",
  "cok amacli",
  "gençlik merkezi",
  "genclik merkezi",
  "voleybol",
  "salonu",
  "kompleksi",
  "tesisi",
  "tesisleri",
  "lisesi",
  "belediyesi",
  "tvf",
  "gençlik",
  "genclik",
  "spor",
  "saha",
  "vestel",
];

const CURATED_VOLLEYBOX_HALLS: Array<{ city?: string; keywords: string[]; vbName: string }> = [
  { city: "istanbul", keywords: ["50. yıl", "50.yıl", "50 yıl", "deniz esinduy"], vbName: "50. Yıl Deniz Esinduy Voleybol Salonu" },
  { city: "istanbul", keywords: ["hasan doğan", "hasan dogan"], vbName: "Hasan Doğan Spor Kompleksi" },
  { city: "istanbul", keywords: ["mimar sinan"], vbName: "Mimar Sinan Spor Salonu" },
  { city: "istanbul", keywords: ["bahçelievler engelliler", "bahcelievler engelliler", "engelliler"], vbName: "Bahçelievler Engelliler Spor Salonu" },
  { city: "istanbul", keywords: ["gazanfer bilge"], vbName: "Gazanfer Bilge Spor Salonu" },
  { city: "istanbul", keywords: ["kurtköy", "kurtkoy"], vbName: "Kurtköy Spor Salonu" },
  { city: "istanbul", keywords: ["mehmet beyazıt", "mehmet beyazit"], vbName: "Mehmet Beyazıt Lisesi Spor Salonu" },
  { city: "istanbul", keywords: ["osman altınkuyu", "osman altinkuyu"], vbName: "Şehit Osman Altınkuyu Spor Salonu" },
  { city: "istanbul", keywords: ["es voleybol"], vbName: "ES Voleybol Salonu" },
  { city: "istanbul", keywords: ["burhan felek"], vbName: "TVF Burhan Felek Vestel Voleybol Salonu" },
  { city: "istanbul", keywords: ["hidayet türkoğlu", "hidayet turkoglu"], vbName: "Hidayet Türkoğlu Spor Kompleksi" },
  { city: "istanbul", keywords: ["tozkoparan"], vbName: "Tozkoparan Spor Salonu" },
  { city: "istanbul", keywords: ["caferağa", "caferaga"], vbName: "Caferağa Spor Salonu" },
  { city: "istanbul", keywords: ["sarıyer", "sariyer"], vbName: "Sarıyer Spor Salonu" },
  { city: "istanbul", keywords: ["müzahir sille", "muzahir sille"], vbName: "Müzahir Sille Spor Salonu" },
  { city: "istanbul", keywords: ["beylikdüzü", "beylikduzu"], vbName: "Beylikdüzü Spor Kompleksi" },
  { city: "istanbul", keywords: ["bağcılar çok amaçlı", "bagcilar cok amacli"], vbName: "Bağcılar Çok Amaçlı Spor Salonu" },
  { city: "ankara", keywords: ["beştepe", "bestepe"], vbName: "Beştepe Voleybol Salonu" },
  { city: "ankara", keywords: ["selim sırrı", "selim sirri"], vbName: "Selim Sırrı Tarcan Zeren Voleybol Salonu" },
  { city: "ankara", keywords: ["başkent", "baskent"], vbName: "TVF Başkent Voleybol Salonu" },
  { city: "ankara", keywords: ["yenimahalle"], vbName: "Yenimahalle Spor Kompleksi" },
  { city: "izmir", keywords: ["fuar izmir", "gaziemir"], vbName: "Fuar İzmir Spor Salonu" },
  { city: "izmir", keywords: ["alsancak", "atatürk voleybol"], vbName: "Atatürk Voleybol Salonu Vestel Spor Kompleksi" },
  { city: "izmir", keywords: ["balçova", "balcova"], vbName: "Balçova Spor Salonu" },
  { city: "izmir", keywords: ["serdar yereli"], vbName: "Serdar Yereli Spor Salonu" },
  { city: "izmir", keywords: ["celal atik"], vbName: "Celal Atik Spor Salonu" },
  { city: "izmir", keywords: ["kınık", "kinik"], vbName: "Kınık Spor Salonu" },
  { city: "bursa", keywords: ["cengiz göllü", "cengiz gollu"], vbName: "TVF Cengiz Göllü Voleybol Salonu" },
  { city: "bursa", keywords: ["çekirge", "cekirge"], vbName: "Çekirge Spor Salonu" },
  { city: "elazig", keywords: ["ahmetaytar", "ahmet aytar"], vbName: "Ahmet Aytar Spor Salonu" },
];

function asciiFoldTr(text: string): string {
  return text
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .replace(/Ş/g, "s")
    .replace(/ş/g, "s")
    .replace(/Ğ/g, "g")
    .replace(/ğ/g, "g")
    .replace(/Ü/g, "u")
    .replace(/ü/g, "u")
    .replace(/Ö/g, "o")
    .replace(/ö/g, "o")
    .replace(/Ç/g, "c")
    .replace(/ç/g, "c")
    .toLowerCase();
}

function normalizeHallForComparison(hall: string): string {
  let h = asciiFoldTr(hall).replace(/[.,\-_/()']/g, " ").replace(/\s+/g, " ").trim();
  for (const noise of HALL_NOISE_WORDS) {
    h = h.replace(new RegExp(`\\b${asciiFoldTr(noise)}\\b`, "gi"), " ");
  }
  return h.replace(/\s+/g, " ").trim();
}

export function doHallsMatch(tvfHall: string, vbHall: string): boolean {
  if (!tvfHall || !vbHall) return false;
  const mappedTvfHall = HALL_MAPPINGS[tvfHall.trim()] || tvfHall;
  const h1 = normalizeHallForComparison(mappedTvfHall);
  const h2 = normalizeHallForComparison(vbHall);
  if (!h1 || !h2) return false;
  if (h1 === h2) return true;
  if (h1.length >= 4 && h2.includes(h1)) return true;
  if (h2.length >= 4 && h1.includes(h2)) return true;

  const w1 = new Set(h1.split(" ").filter((w) => w.length >= 3));
  const w2 = new Set(h2.split(" ").filter((w) => w.length >= 3));
  if (w1.size === 0 || w2.size === 0) return false;

  let commonCount = 0;
  for (const word of w1) {
    if (w2.has(word)) commonCount += 1;
  }
  const minLen = Math.min(w1.size, w2.size);
  return minLen > 0 && commonCount / minLen >= 0.6;
}

function lookupHallMapping(cleanHall: string, cityNorm: string): string | null {
  if (HALL_MAPPINGS[cleanHall]) return HALL_MAPPINGS[cleanHall];
  if (cityNorm) {
    const hallKey = asciiFoldTr(cleanHall).replace(/[.,\-_/()']/g, " ").replace(/\s+/g, " ").trim();
    const hallCompact = hallKey.replace(/\s+/g, "");
    if (HALL_MAPPINGS[`${cityNorm}::${hallCompact}`]) return HALL_MAPPINGS[`${cityNorm}::${hallCompact}`];
    if (HALL_MAPPINGS[`${cityNorm}::${hallKey}`]) return HALL_MAPPINGS[`${cityNorm}::${hallKey}`];
    const hallLower = asciiFoldTr(cleanHall);
    if (HALL_MAPPINGS[`${cityNorm}::${hallLower}`]) return HALL_MAPPINGS[`${cityNorm}::${hallLower}`];
  }
  return null;
}

/** Resolves a TVF hall string to its official Volleybox arena name when known. */
export function getResolvedVolleyboxHallName(
  tvfHall?: string | null,
  city?: string,
  allMatches?: Match[],
  matchVbHall?: string | null
): string {
  const cleanHall = (tvfHall || "").trim();
  if (!cleanHall || cleanHall === "TBD") return "";

  if (matchVbHall && matchVbHall.trim() && doHallsMatch(cleanHall, matchVbHall.trim())) {
    return matchVbHall.trim();
  }

  const cityNorm = city && city !== "Tüm İller" ? asciiFoldTr(city.trim()) : "";

  if (allMatches && allMatches.length > 0) {
    for (const m of allMatches) {
      const candidateVbHall = m.volleybox?.vb_hall?.trim();
      if (!candidateVbHall) continue;
      if (cityNorm && m.city && asciiFoldTr(m.city.trim()) !== cityNorm) continue;
      if (doHallsMatch(cleanHall, candidateVbHall)) {
        return candidateVbHall;
      }
    }
  }

  const hallFolded = asciiFoldTr(cleanHall);
  for (const entry of CURATED_VOLLEYBOX_HALLS) {
    if (entry.city && cityNorm && entry.city !== cityNorm) continue;
    if (entry.keywords.some((kw) => hallFolded.includes(asciiFoldTr(kw)))) {
      return entry.vbName;
    }
  }

  const mapped = lookupHallMapping(cleanHall, cityNorm);
  if (mapped) return mapped;

  if (allMatches && allMatches.length > 0) {
    for (const m of allMatches) {
      const candidateVbHall = m.volleybox?.vb_hall?.trim();
      if (!candidateVbHall) continue;
      if (doHallsMatch(cleanHall, candidateVbHall)) {
        return candidateVbHall;
      }
    }
  }

  return cleanHall;
}

/** Resolves official Volleybox team name (`matched_as`) with TVF name fallback. */
export function getResolvedVolleyboxTeamName(
  teamName: string,
  category?: string,
  city?: string
): string {
  if (!teamName || !teamName.trim()) return "";
  const mapping = getVolleyboxMapping(teamName, category, undefined, city);
  return mapping?.matched_as?.trim() || teamName.trim();
}

/** Formats TVF set scores into clean comma-separated Volleybox entry text. */
export function formatSetScoresForVolleybox(setScores?: string[] | null): string {
  if (!Array.isArray(setScores) || setScores.length === 0) return "";
  return setScores
    .map((s) =>
      String(s || "")
        .replace(/[()]/g, "")
        .replace(/\s+/g, "")
        .replace(/[:–]/g, "-")
        .trim()
    )
    .filter(Boolean)
    .join(", ");
}

/** Builds a concise single-line Volleybox operator entry summary for a match. */
export function formatMatchForVolleyboxCopy(
  match: Match,
  defaultCity?: string,
  allMatches?: Match[]
): string {
  const effectiveCity = match.city || (defaultCity && defaultCity !== "Tüm İller" ? defaultCity : undefined);
  const home = getResolvedVolleyboxTeamName(match.home_team, match.category, effectiveCity);
  const away = getResolvedVolleyboxTeamName(match.away_team, match.category, effectiveCity);
  const datePart = [match.date && match.date !== "TBD" ? match.date : "TBD", match.time && match.time !== "--:--" ? match.time : ""]
    .filter(Boolean)
    .join(" ");

  const scored = isMatchScored(match);
  const scorePart = scored
    ? `${match.home_score ?? ""}-${match.away_score ?? ""}`.replace(/^-|-$/g, "") || match.score || ""
    : "";
  const setsText = scored ? formatSetScoresForVolleybox(match.set_scores) : "";
  const resultPart = scorePart ? (setsText ? `${scorePart} (${setsText})` : scorePart) : "";
  const hallPart = getResolvedVolleyboxHallName(match.hall, effectiveCity, allMatches, match.volleybox?.vb_hall);

  return [datePart, `${home} - ${away}`, resultPart, hallPart].filter(Boolean).join(" | ");
}

/** Returns true when a match belongs to the parsed standing group context. */
function matchBelongsToStandingContext(
  m: Match,
  ctx: ReturnType<typeof parseStandingKey>
): boolean {
  const ctxCity = ctx.city || "";
  if (ctxCity && m.city && trLower(m.city) !== trLower(ctxCity)) return false;
  const league = trLower(ctx.leagueFullName || "");
  if (league && m.category) {
    const cat = trLower(m.category);
    if (!trIncludes(cat, league) && !trIncludes(league, cat)) return false;
  }
  if (ctx.displayGroup && ctx.displayGroup !== "Genel" && m.group && !sameGroup(m.group, ctx.displayGroup)) {
    return false;
  }
  return true;
}

/** Computes volleyball standings points (3-0/3-1 -> 3/0, 3-2 -> 2/1). */
function computeVolleyballMatchPoints(homeScore: number, awayScore: number): { homePts: number; awayPts: number } {
  if (homeScore > awayScore) {
    return awayScore >= 2 ? { homePts: 2, awayPts: 1 } : { homePts: 3, awayPts: 0 };
  }
  return homeScore >= 2 ? { homePts: 1, awayPts: 2 } : { homePts: 0, awayPts: 3 };
}

/**
 * Detects groups with forfeit (`25-0`) matches or discrepancies between official TVF
 * standings and calculated results from finished matches.
 */
export function detectStandingsAnomalies(
  matches: Match[],
  standings?: Record<string, StandingItem[]>,
  defaultCity?: string
): StandingsAnomalyItem[] {
  const anomalies: StandingsAnomalyItem[] = [];
  const coveredGroupSignatures = new Set<string>();

  if (standings && Object.keys(standings).length > 0) {
    for (const [groupKey, items] of Object.entries(standings)) {
      if (!Array.isArray(items) || items.length === 0) continue;

      const ctx = parseStandingKey(groupKey, defaultCity);
      const groupMatches = matches.filter((m) => matchBelongsToStandingContext(m, ctx) && isMatchScored(m));
      if (groupMatches.length === 0) continue;

      const forfeitMatchCount = groupMatches.filter((m) => getMatchForfeitInfo(m).isForfeit).length;

      // Calculate played/won/points per normalized team name
      const calcByTeam = new Map<string, { played: number; won: number; points: number }>();
      const addResult = (team: string, wonMatch: boolean, pts: number) => {
        const key = trLower(team.trim());
        const prev = calcByTeam.get(key) || { played: 0, won: 0, points: 0 };
        calcByTeam.set(key, {
          played: prev.played + 1,
          won: prev.won + (wonMatch ? 1 : 0),
          points: prev.points + pts,
        });
      };

      for (const m of groupMatches) {
        const h = m.home_score ?? Number(m.score?.split("-")[0]?.trim());
        const a = m.away_score ?? Number(m.score?.split("-")[1]?.trim());
        if (Number.isNaN(h) || Number.isNaN(a) || h === a) continue;
        const { homePts, awayPts } = computeVolleyballMatchPoints(h, a);
        addResult(m.home_team, h > a, homePts);
        addResult(m.away_team, a > h, awayPts);
      }

      const discrepancyTeams: StandingsAnomalyTeamDiff[] = [];
      for (const row of items) {
        if (!row.team) continue;
        const key = trLower(row.team.trim());
        const calc = calcByTeam.get(key);
        if (!calc) continue;

        const tvfPlayed = row.played ?? 0;
        const tvfWon = row.won ?? 0;
        const tvfPoints = row.points ?? 0;

        if (tvfPlayed !== calc.played || tvfWon !== calc.won) {
          discrepancyTeams.push({
            team: row.team,
            tvfPlayed,
            calcPlayed: calc.played,
            tvfWon,
            calcWon: calc.won,
            tvfPoints,
            calcPoints: calc.points,
          });
        }
      }

      if (forfeitMatchCount > 0 || discrepancyTeams.length > 0) {
        const effCity = ctx.city || (defaultCity && defaultCity !== "Tüm İller" ? defaultCity : "Genel");
        coveredGroupSignatures.add(`${trLower(effCity)}::${trLower(ctx.leagueFullName)}`);
        anomalies.push({
          groupKey,
          city: effCity,
          category: ctx.leagueFullName,
          forfeitMatchCount,
          discrepancyTeams,
        });
      }
    }
  }

  // Also capture forfeit groups from matches if standings data wasn't present for that group
  const forfeitGroups = new Map<string, { city: string; category: string; count: number }>();
  for (const m of matches) {
    if (!isMatchScored(m) || !getMatchForfeitInfo(m).isForfeit) continue;
    const effCity = m.city || (defaultCity && defaultCity !== "Tüm İller" ? defaultCity : "Genel");
    const sig = `${trLower(effCity)}::${trLower(m.category || "")}`;
    if (coveredGroupSignatures.has(sig)) continue;
    const groupSuffix = m.group ? ` - ${m.group}` : "";
    const key = `${effCity} - ${m.category || "Voleybol Ligi"}${groupSuffix}`;
    const existing = forfeitGroups.get(key) || {
      city: effCity,
      category: `${m.category || "Voleybol Ligi"}${groupSuffix}`,
      count: 0,
    };
    existing.count += 1;
    forfeitGroups.set(key, existing);
  }

  for (const [groupKey, info] of forfeitGroups.entries()) {
    anomalies.push({
      groupKey,
      city: info.city,
      category: info.category,
      forfeitMatchCount: info.count,
      discrepancyTeams: [],
    });
  }

  return anomalies.sort(
    (a, b) => b.forfeitMatchCount + b.discrepancyTeams.length - (a.forfeitMatchCount + a.discrepancyTeams.length)
  );
}

function getTodayIstanbulDateStr(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export type WorkbenchAgeGroup = "Genç" | "Yıldız" | "Diğer";

export function getMatchAgeGroupLabel(m: Match): WorkbenchAgeGroup {
  const txt = trLower(`${m.age_group || ""} ${m.category || ""}`);
  if (txt.includes("genç") || txt.includes("genc") || /\bu18\b/.test(txt)) {
    return "Genç";
  }
  if (txt.includes("yıldız") || txt.includes("yildiz") || /\bu16\b/.test(txt)) {
    return "Yıldız";
  }
  return "Diğer";
}

function getMatchAgeGroupOrder(m: Match): number {
  const grp = getMatchAgeGroupLabel(m);
  if (grp === "Genç") return 0;
  if (grp === "Yıldız") return 1;
  return 2;
}

/**
 * Classifies all TVF matches & standings into operator queues for Volleybox data entry.
 */
export function buildVolleyboxWorkbenchData(
  matches: Match[],
  standings?: Record<string, StandingItem[]>,
  defaultCity?: string,
  todayStr: string = getTodayIstanbulDateStr()
): VolleyboxWorkbenchData {
  const missingScores: Match[] = [];
  const discrepancies: Match[] = [];
  const timeAnnounced: Match[] = [];
  const unsynced: Match[] = [];
  const unmappedMap = new Map<string, UnmappedTeamItem>();

  const hasValidTvfTime = (raw?: string | null): boolean => {
    const t = raw?.trim().toLowerCase() || "";
    return Boolean(t && t !== "--:--" && t !== "00:00" && t !== "tbd" && t !== "-" && t !== "belirsiz");
  };

  let validMatchesCount = 0;
  let syncedMatchesCount = 0;

  const isPlaceholderTeam = (teamName?: string | null): boolean => {
    const clean = teamName?.trim();
    if (!clean) return false;
    const normalized = trNormalize(clean);
    return (
      normalized === "tbd" ||
      normalized === "bay" ||
      BRACKET_RESULT_RE.test(normalized) ||
      BRACKET_SEED_RE.test(normalized)
    );
  };

  const trackUnmappedTeam = (teamName: string, category: string, city: string) => {
    const clean = teamName?.trim();
    if (!clean) return;
    if (isPlaceholderTeam(clean)) return;
    const mapping = getVolleyboxMapping(clean, category, undefined, city);
    if (mapping?.volleybox_url) return;

    const dedupeKey = `${trLower(city)}::${trLower(category)}::${trLower(clean)}`;
    const existing = unmappedMap.get(dedupeKey);
    if (existing) {
      existing.matchCount += 1;
      return;
    }

    const leagueMapping = getVolleyboxLeagueMapping(category, city);
    unmappedMap.set(dedupeKey, {
      key: dedupeKey,
      teamName: clean,
      city,
      category,
      matchCount: 1,
      volleyboxSearchUrl: `https://women.volleybox.net/tr/search?q=${encodeURIComponent(clean)}`,
      leagueVolleyboxUrl: leagueMapping?.volleybox_url ?? null,
    });
  };

  for (const m of matches) {
    const effectiveCity = m.city || (defaultCity && defaultCity !== "Tüm İller" ? defaultCity : "Genel");
    const effectiveCategory = m.category || m.age_group || "Voleybol Ligi";
    const hasValidDate = Boolean(m.date && VALID_DATE_RE.test(m.date));
    const scored = isMatchScored(m);

    if (hasValidDate) {
      validMatchesCount += 1;
      if (m.volleybox?.synced) {
        syncedMatchesCount += 1;
      }
    }

    // Queue 1: TVF has score, Volleybox is synced but missing score
    if (scored && m.volleybox?.synced && !m.volleybox?.has_score) {
      missingScores.push(m);
    }

    // Queue 2: Bulletin discrepancy between TVF and Volleybox (schedule changed)
    // Past-dated unscored matches cannot have schedule fields edited on Volleybox until a score is entered.
    if (
      m.volleybox?.synced &&
      m.volleybox?.discrepancy?.has_diff &&
      !(isPastUnscoredMatch(m, todayStr) && !m.volleybox?.has_score)
    ) {
      const disc = m.volleybox.discrepancy;
      const resolvedHall = getResolvedVolleyboxHallName(m.hall, effectiveCity, matches, m.volleybox?.vb_hall);
      const effectiveHallDiff = Boolean(
        disc.hall_diff && (!disc.vb_hall || trLower(resolvedHall) !== trLower(disc.vb_hall.trim()))
      );
      if (disc.date_diff || disc.time_diff || effectiveHallDiff) {
        discrepancies.push(m);
      }
    }

    // Queue 2b: Entered on Volleybox without a time, and TVF now has a real time announced
    const vbTimeRaw = m.volleybox?.vb_time?.trim() || "";
    const missingVbTime = !vbTimeRaw || vbTimeRaw === "00:00";
    if (
      m.volleybox?.synced &&
      missingVbTime &&
      hasValidTvfTime(m.time) &&
      !(isPastUnscoredMatch(m, todayStr) && !m.volleybox?.has_score)
    ) {
      timeAnnounced.push(m);
    }

    // Queue 3: Dated TVF matches not yet entered on Volleybox
    // (excluding unannounced halls, past-dated unscored matches, and bracket placeholders)
    if (
      hasValidDate &&
      !m.volleybox?.synced &&
      !isUnannouncedHall(m.hall) &&
      !isPastUnscoredMatch(m, todayStr) &&
      !isPlaceholderTeam(m.home_team) &&
      !isPlaceholderTeam(m.away_team)
    ) {
      unsynced.push(m);
    }

    // Queue 4: Unmapped teams across matches
    trackUnmappedTeam(m.home_team, effectiveCategory, effectiveCity);
    trackUnmappedTeam(m.away_team, effectiveCategory, effectiveCity);
  }

  const compareCategoryAndGroup = (a: Match, b: Match): number => {
    const catCmp = (a.category || "").trim().localeCompare((b.category || "").trim(), "tr", { numeric: true });
    if (catCmp !== 0) return catCmp;
    return (a.group || "").trim().localeCompare((b.group || "").trim(), "tr", { numeric: true });
  };

  const compareByCityThenNewest = (a: Match, b: Match): number => {
    const cityA = (a.city || defaultCity || "").trim();
    const cityB = (b.city || defaultCity || "").trim();
    const cityCmp = cityA.localeCompare(cityB, "tr");
    if (cityCmp !== 0) return cityCmp;
    const catGroupCmp = compareCategoryAndGroup(a, b);
    if (catGroupCmp !== 0) return catGroupCmp;
    return (b.date || "").localeCompare(a.date || "") || (b.time || "").localeCompare(a.time || "");
  };

  const compareByCityAgeThenNewest = (a: Match, b: Match): number => {
    const cityA = (a.city || defaultCity || "").trim();
    const cityB = (b.city || defaultCity || "").trim();
    const cityCmp = cityA.localeCompare(cityB, "tr");
    if (cityCmp !== 0) return cityCmp;
    const ageRankDiff = getMatchAgeGroupOrder(a) - getMatchAgeGroupOrder(b);
    if (ageRankDiff !== 0) return ageRankDiff;
    const catGroupCmp = compareCategoryAndGroup(a, b);
    if (catGroupCmp !== 0) return catGroupCmp;
    return (b.date || "").localeCompare(a.date || "") || (b.time || "").localeCompare(a.time || "");
  };

  const compareByCityAgeEarliestFirst = (a: Match, b: Match): number => {
    const cityA = (a.city || defaultCity || "").trim();
    const cityB = (b.city || defaultCity || "").trim();
    const cityCmp = cityA.localeCompare(cityB, "tr");
    if (cityCmp !== 0) return cityCmp;
    const ageRankDiff = getMatchAgeGroupOrder(a) - getMatchAgeGroupOrder(b);
    if (ageRankDiff !== 0) return ageRankDiff;
    const catGroupCmp = compareCategoryAndGroup(a, b);
    if (catGroupCmp !== 0) return catGroupCmp;
    return (a.date || "").localeCompare(b.date || "") || (a.time || "").localeCompare(b.time || "");
  };

  missingScores.sort(compareByCityAgeEarliestFirst);
  discrepancies.sort(compareByCityAgeEarliestFirst);
  timeAnnounced.sort(compareByCityAgeEarliestFirst);
  unsynced.sort(compareByCityThenNewest);

  const unmappedTeams = Array.from(unmappedMap.values()).sort(
    (a, b) => b.matchCount - a.matchCount || a.city.localeCompare(b.city, "tr") || a.teamName.localeCompare(b.teamName, "tr")
  );

  const standingsAnomalies = detectStandingsAnomalies(matches, standings, defaultCity);

  const counts: VolleyboxWorkbenchCounts = {
    missingScores: missingScores.length,
    discrepancies: discrepancies.length,
    timeAnnounced: timeAnnounced.length,
    unsynced: unsynced.length,
    unmappedTeams: unmappedTeams.length,
    standingsAnomalies: standingsAnomalies.length,
    totalActionable:
      missingScores.length +
      discrepancies.length +
      timeAnnounced.length +
      unsynced.length +
      unmappedTeams.length +
      standingsAnomalies.length,
    totalValidMatches: validMatchesCount,
    syncedMatches: syncedMatchesCount,
    syncPercent: validMatchesCount > 0 ? Math.round((syncedMatchesCount / validMatchesCount) * 100) : 0,
  };

  return {
    missingScores,
    discrepancies,
    timeAnnounced,
    unsynced,
    unmappedTeams,
    standingsAnomalies,
    counts,
  };
}

export const VOLLEYBOX_EXCEL_HEADERS = [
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
] as const;

export const VOLLEYBOX_EXCEL_MAX_ROWS = 200;

/**
 * Strips the trailing season suffix (e.g. " 2026/27") from a Volleybox league mapping name,
 * matching Volleybox's updated Excel import template where Season has its own column.
 */
export function getVolleyboxTournamentName(category?: string, city?: string): string {
  if (!category || !category.trim()) return "";
  const mapping = getVolleyboxLeagueMapping(category, city);
  const raw = (mapping?.matched_as || "").trim();
  return raw.replace(/\s+20\d{2}\/\d{2}$/, "").trim();
}

export function getVolleyboxTournamentSeason(category?: string, city?: string): string {
  if (!category || !category.trim()) return "2026/27";
  const mapping = getVolleyboxLeagueMapping(category, city);
  if (mapping?.season?.trim()) return mapping.season.trim();
  const match = (mapping?.matched_as || "").trim().match(/(20\d{2}\/\d{2})$/);
  return match ? match[1] : "2026/27";
}

function vbOrdinal(n: number): string {
  if (n === 12) return "12nd";
  if (n === 13) return "13rd";
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  const last = n % 10;
  if (last === 1) return `${n}st`;
  if (last === 2) return `${n}nd`;
  if (last === 3) return `${n}rd`;
  return `${n}th`;
}

/**
 * Maps a TVF group/stage label to an exact option from Volleybox's official Round dropdown.
 */
export function mapGroupToVolleyboxRound(
  group?: string,
  category?: string,
  isSingleGroup = false,
  isSingleMatchGroup = false,
  city?: string
): string {
  const raw = (group || "").trim();
  const grpLower = trLower(raw);
  const catLower = trLower(category || "");

  const weekMatch = grpLower.match(/\b(\d+)\s*\.?\s*(?:hafta|round)\b/);
  if (
    weekMatch &&
    (catLower.includes("sultanlar") || catLower.includes("kadınlar") || catLower.includes("kadinlar") || grpLower.includes("hafta"))
  ) {
    return `regular season - ${vbOrdinal(Number(weekMatch[1]))} round`;
  }

  if (/(?:[çc]eyrek\s*final|quarter[\s-]*final|[çc]\.\s*final)/.test(grpLower)) {
    const letterMatch = grpLower.match(/\b([a-e])\b(?:\s*grub[uı]?)?$/) || grpLower.match(/\b([a-e])\s+grub/);
    if (letterMatch) return `Quarter Final - Group ${letterMatch[1].toUpperCase()}`;
    const numMatch = grpLower.match(/\b(\d+)\s*\.?\s*(?:grup)?/);
    if (numMatch) return `Quarter Final - Group ${numMatch[1]}`;
    return "Quarter Final";
  }

  if (/\b(?:yar[ıi]\s*final|semi[\s-]*final)\b/.test(grpLower)) {
    const cityLower = trLower(city || "");
    if (cityLower.includes("bursa") && catLower.includes("yıldız")) {
      const bursaLetterMatch = grpLower.match(/\b([fg])\b(?:\s*grub[uı]?)?$/) || grpLower.match(/\b([fg])\s+grub/);
      if (bursaLetterMatch) {
        return bursaLetterMatch[1] === "f" ? "Semi Final - Group A" : "Semi Final - Group B";
      }
    }
    if (cityLower.includes("bursa") && (catLower.includes("genç") || catLower.includes("genc"))) {
      const bursaLetterMatch = grpLower.match(/\b([ef])\b(?:\s*grub[uı]?)?$/) || grpLower.match(/\b([ef])\s+grub/);
      if (bursaLetterMatch) {
        return bursaLetterMatch[1] === "e" ? "Semi Final - Group A" : "Semi Final - Group B";
      }
    }
    const letterMatch = grpLower.match(/\b([a-e])\b(?:\s*grub[uı]?)?$/) || grpLower.match(/\b([a-e])\s+grub/);
    if (letterMatch) return `Semi Final - Group ${letterMatch[1].toUpperCase()}`;
    const numMatch = grpLower.match(/\b([1-4])\s*\.?\s*(?:grup)?/);
    if (numMatch) return `Semi Final - Group ${numMatch[1]}`;
    return "Semi Final";
  }

  if (/\b(?:3\.?\s*l[üu]k|3\s*[-/]\s*4|third\s*place|[üu][çc][üu]nc[üu]l[üu]k)\b/.test(grpLower)) {
    return "3rd place match";
  }

  if (/\bfinal\b/.test(grpLower)) {
    const letterMatch =
      grpLower.match(/\b([a-e])\b(?:\s*\.?\s*(?:grubu?|grup|grb\.?|gr\.?))?$/) ||
      grpLower.match(/\b([a-e])\s+(?:grubu?|grup|grb\.?|gr\.?)/);
    if (letterMatch && ["A", "B", "E"].includes(letterMatch[1].toUpperCase())) {
      return `Final - Group ${letterMatch[1].toUpperCase()}`;
    }
    const numMatch = grpLower.match(/\b(\d+)\s*\.?\s*grup/);
    if (numMatch) return `Final - Group ${numMatch[1]}`;
    if (isSingleMatchGroup) return "final";
    if (
      grpLower.includes("grup") ||
      grpLower.includes("grub") ||
      grpLower.includes("round") ||
      grpLower.includes("etab") ||
      grpLower.includes("etap")
    ) {
      return "Final Round";
    }
    return "final";
  }

  if (/play[\s-]*off/.test(grpLower)) {
    const letterMatch = grpLower.match(/\b([a-p])\s*\.?\s*(?:grup)?/);
    if (letterMatch) return `Playoff Group ${letterMatch[1].toUpperCase()}`;
    return "Play-Off";
  }

  if (/\bklasman\b/.test(grpLower)) {
    const letterMatch = grpLower.match(/\b([a-x])\b(?:\s*grub[uı]?)?$/) || grpLower.match(/\b([a-x])\s+grub/);
    if (letterMatch) return `Classification - Group ${letterMatch[1].toUpperCase()}`;
    const numMatch = grpLower.match(/\b(\d+)\s*\.?\s*(?:grup)?/);
    if (numMatch) return `Classification - Group ${numMatch[1]}`;
    return "Classification";
  }

  if (/\b(?:2\.\s*tur|2nd\s*round|ikinci\s*tur)\b/.test(grpLower)) {
    const letterMatch = grpLower.match(/\b([a-x])\b(?:\s*grub[uı]?)?$/) || grpLower.match(/\b([a-x])\s+grub/);
    if (letterMatch) return `2nd round - Group ${letterMatch[1].toUpperCase()}`;
    const numMatch = grpLower.match(/\b(\d+)\s*\.?\s*(?:grup)?/);
    if (numMatch) return `2nd round - Group ${numMatch[1]}`;
    return "2nd round";
  }

  if (isSingleGroup || !raw || grpLower === "gruplar" || grpLower === "tek grup" || grpLower === "normal sezon") {
    return "1st round";
  }

  const grpLetterMatch =
    grpLower.match(/^([a-x])\s*(?:grubu?|grup|grb\.?|gr\.?)?$/) ||
    grpLower.match(/\b([a-x])\s+(?:grubu?|grup|grb\.?|gr\.?)(?:\s|$|\.)/);
  if (grpLetterMatch) {
    return `Group ${grpLetterMatch[1].toUpperCase()}`;
  }

  const grpNumMatch = grpLower.match(/^(\d+)\s*\.?\s*(?:grup|grubu)?$/);
  if (grpNumMatch) {
    const num = Number(grpNumMatch[1]);
    if (num >= 1 && num <= 64) return `Group ${num}`;
  }

  return "1st round";
}

function formatExcelTime(rawTime?: string | null): string | null {
  const t = (rawTime || "").trim();
  if (!t || t === "--:--" || t === "TBD" || t === "-") return null;
  const hm = t.match(/^(\d{1,2}):(\d{2})$/);
  if (hm) return `${hm[1].padStart(2, "0")}:${hm[2]}:00`;
  const hms = t.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (hms) return `${hms[1].padStart(2, "0")}:${hms[2]}:${hms[3]}`;
  return null;
}

/**
 * Builds verified (city, rawHall) -> vb_hall and global rawHall -> vb_hall lookups
 * from already-synced Volleybox matches, falling back to curated hall resolution.
 */
function buildArenaResolver(allMatches: Match[], defaultCity?: string) {
  const cityCounts = new Map<string, Map<string, number>>();
  const globalCounts = new Map<string, Map<string, number>>();

  for (const m of allMatches) {
    const vbHall = m.volleybox?.vb_hall?.trim();
    const rawHall = m.hall?.trim();
    if (!vbHall || !rawHall) continue;
    const cityKey = trLower((m.city || defaultCity || "").trim());
    const hallKey = trLower(rawHall);
    const ck = `${cityKey}:::${hallKey}`;

    if (!cityCounts.has(ck)) cityCounts.set(ck, new Map());
    const cMap = cityCounts.get(ck)!;
    cMap.set(vbHall, (cMap.get(vbHall) || 0) + 1);

    if (!globalCounts.has(hallKey)) globalCounts.set(hallKey, new Map());
    const gMap = globalCounts.get(hallKey)!;
    gMap.set(vbHall, (gMap.get(vbHall) || 0) + 1);
  }

  const pickBest = (counts?: Map<string, number>): string | null => {
    if (!counts || counts.size === 0) return null;
    let bestName: string | null = null;
    let bestCount = -1;
    for (const [name, cnt] of counts.entries()) {
      if (cnt > bestCount) {
        bestName = name;
        bestCount = cnt;
      }
    }
    return bestName;
  };

  return (rawHall?: string, city?: string): string => {
    const clean = (rawHall || "").trim();
    if (!clean) return "";
    const hallKey = trLower(clean);
    const cityKey = trLower((city || "").trim());
    const cityNorm = city && city !== "Tüm İller" ? asciiFoldTr(city.trim()) : "";
    return (
      pickBest(cityCounts.get(`${cityKey}:::${hallKey}`)) ||
      lookupHallMapping(clean, cityNorm) ||
      pickBest(globalCounts.get(hallKey)) ||
      getResolvedVolleyboxHallName(clean, city)
    );
  };
}

/**
 * Converts unsynced matches into Volleybox Excel template rows ("Matches" sheet).
 * Matches without a known Volleybox tournament name are skipped and counted.
 */
export function buildVolleyboxExcelRows(
  unsyncedMatches: Match[],
  allMatches: Match[],
  defaultCity?: string
): { rows: XlsxCellValue[][]; skippedCount: number } {
  const resolveArena = buildArenaResolver(allMatches, defaultCity);

  // Detect single-group tournaments so Round maps to "1st round",
  // and count matches per (city, category, group) so single-match finals map to "final".
  const groupsByTournament = new Map<string, Set<string>>();
  const groupMatchCounts = new Map<string, number>();
  for (const m of allMatches) {
    const c = m.city || defaultCity || "";
    const cat = m.category || "";
    const key = `${trLower(c)}:::${trLower(cat)}`;
    if (!groupsByTournament.has(key)) groupsByTournament.set(key, new Set());
    if (m.group && m.group.trim()) {
      const gLower = trLower(m.group.trim());
      groupsByTournament.get(key)!.add(gLower);
      const gCountKey = `${key}:::${gLower}`;
      groupMatchCounts.set(gCountKey, (groupMatchCounts.get(gCountKey) || 0) + 1);
    }
  }

  const rows: XlsxCellValue[][] = [];
  let skippedCount = 0;

  for (const m of unsyncedMatches) {
    const effectiveCity = m.city || defaultCity || "";
    const effectiveCat = m.category || "Genç Kızlar Süper Lig";
    const leagueMapping = getVolleyboxLeagueMapping(effectiveCat, effectiveCity);
    const tournament = getVolleyboxTournamentName(effectiveCat, effectiveCity);
    if (!tournament || !leagueMapping?.volleybox_url?.trim()) {
      skippedCount += 1;
      continue;
    }

    const homeMapping = getVolleyboxMapping(m.home_team, effectiveCat, undefined, effectiveCity);
    const awayMapping = getVolleyboxMapping(m.away_team, effectiveCat, undefined, effectiveCity);
    if (!homeMapping?.volleybox_url?.trim() || !awayMapping?.volleybox_url?.trim()) {
      skippedCount += 1;
      continue;
    }

    const tournGroups = groupsByTournament.get(`${trLower(effectiveCity)}:::${trLower(effectiveCat)}`);
    const isSingleGroup =
      !tournGroups ||
      tournGroups.size <= 1 ||
      Array.from(tournGroups).some((g) => g.includes("tek")) ||
      trLower(effectiveCity).includes("kırklareli") ||
      trLower(effectiveCity).includes("kirklareli");

    const season = getVolleyboxTournamentSeason(effectiveCat, effectiveCity);
    const homeTeam = getResolvedVolleyboxTeamName(m.home_team, effectiveCat, effectiveCity);
    const awayTeam = getResolvedVolleyboxTeamName(m.away_team, effectiveCat, effectiveCity);
    const gCountKey = `${trLower(effectiveCity)}:::${trLower(effectiveCat)}:::${trLower((m.group || "").trim())}`;
    const isSingleMatchGroup = groupMatchCounts.get(gCountKey) === 1;
    const round = mapGroupToVolleyboxRound(m.group, effectiveCat, isSingleGroup, isSingleMatchGroup, effectiveCity);
    const arena = resolveArena(m.hall, effectiveCity);

    let homeSets: number | null = null;
    let awaySets: number | null = null;
    if (
      m.home_score !== null &&
      m.home_score !== undefined &&
      m.away_score !== null &&
      m.away_score !== undefined &&
      (m.home_score > 0 || m.away_score > 0)
    ) {
      homeSets = m.home_score;
      awaySets = m.away_score;
    } else if (isMatchScored(m)) {
      const forfeit = getMatchForfeitInfo(m);
      if (forfeit.isForfeit && forfeit.winner === "home") {
        homeSets = 3;
        awaySets = 0;
      } else if (forfeit.isForfeit && forfeit.winner === "away") {
        homeSets = 0;
        awaySets = 3;
      }
    }

    rows.push([
      "Women",
      m.date,
      formatExcelTime(m.time),
      tournament,
      season,
      round,
      homeTeam,
      awayTeam,
      homeSets,
      awaySets,
      arena,
    ]);
  }

  return { rows, skippedCount };
}
