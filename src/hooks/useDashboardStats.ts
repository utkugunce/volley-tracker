import { useMemo } from "react";
import type { FixturesData } from "@/types/fixture";
import { isMatchScored } from "@/utils/matchScoring";
import { isMatchPlayedOrScored } from "@/utils/calendar";
import { computeVolleyboxStats } from "@/utils/dashboardFilters";
import type { CityListItem } from "@/hooks/useCitiesList";

interface UseDashboardStatsOptions {
  data: FixturesData;
  citiesList: CityListItem[];
  currentCitySlug: string;
  todayStr: string;
  yesterdayStr: string;
}

/** Header rozetleri, sekme sayaçları ve Volleybox istatistikleri için türetilmiş değerler. */
export function useDashboardStats({
  data,
  citiesList,
  currentCitySlug,
  todayStr,
  yesterdayStr,
}: UseDashboardStatsOptions) {
  // Tek geçişte tüm maç sayaçları, benzersiz tarihler, takım adları ve Volleybox istatistikleri
  const derived = useMemo(() => {
    const matches = data?.matches || [];
    const teamSet = new Set<string>(Array.isArray(data?.all_teams) ? data.all_teams : []);
    const resultDatesSet = new Set<string>();

    let todayMatchesCount = 0;
    let validAll = 0;
    let validUpcoming = 0;
    let validFinished = 0;
    let loadedPlayedOrScored = 0;
    let loadedScored = 0;
    let liveMatchesCount = 0;
    let yesterdayResultsCount = 0;

    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      if (m.home_team) teamSet.add(m.home_team);
      if (m.away_team) teamSet.add(m.away_team);

      const scored = isMatchScored(m);
      if (scored) loadedScored++;

      if (m.date === todayStr || (m.date === yesterdayStr && !scored)) {
        todayMatchesCount++;
      }
      if (m.date === yesterdayStr) {
        yesterdayResultsCount++;
      }
      if (m.status === "live") {
        liveMatchesCount++;
      }

      if (m.date && m.date !== "TBD") {
        validAll++;
        if (m.status === "upcoming") validUpcoming++;
        else if (m.status === "finished") validFinished++;
      }

      if (isMatchPlayedOrScored(m, todayStr)) {
        loadedPlayedOrScored++;
        if (m.date && m.date !== "TBD") {
          resultDatesSet.add(m.date);
        }
      }
    }

    const resultsCount =
      typeof data?.results_count === "number" && data.total_matches > matches.length
        ? Math.max(data.results_count, loadedPlayedOrScored)
        : loadedPlayedOrScored;

    const scoredMatchesCount = data?.scored_matches ?? loadedScored;

    return {
      allTeamNames: Array.from(teamSet).sort((a, b) => a.localeCompare(b, "tr")),
      todayMatchesCount,
      uniqueResultDates: Array.from(resultDatesSet).sort().reverse(),
      counts: { all: validAll, upcoming: validUpcoming, finished: validFinished },
      resultsCount,
      liveMatchesCount,
      yesterdayResultsCount,
      scoredMatchesCount,
      volleyboxStats: computeVolleyboxStats(matches, todayStr),
    };
  }, [data, todayStr, yesterdayStr]);

  // Türkiye genelindeki toplam maç sayısı
  const totalMatchesAcrossAll = useMemo(() => {
    return citiesList.reduce((acc, c) => acc + (c.matches_count || 0), 0);
  }, [citiesList]);

  // Türkiye genelindeki toplam biten / sonuçlanan maç sayısı (seçili il çift sayılmaz)
  const totalResultsAcrossAll = useMemo(() => {
    if (currentCitySlug === "all") return derived.resultsCount;
    return citiesList.reduce((acc, c) => {
      if (c.slug === currentCitySlug) return acc;
      return acc + (c.finished_count || c.scored_matches || 0);
    }, derived.resultsCount);
  }, [citiesList, currentCitySlug, derived.resultsCount]);

  return {
    allTeamNames: derived.allTeamNames,
    todayMatchesCount: derived.todayMatchesCount,
    totalMatchesAcrossAll,
    uniqueResultDates: derived.uniqueResultDates,
    counts: derived.counts,
    resultsCount: derived.resultsCount,
    liveMatchesCount: derived.liveMatchesCount,
    yesterdayResultsCount: derived.yesterdayResultsCount,
    totalResultsAcrossAll,
    scoredMatchesCount: derived.scoredMatchesCount,
    volleyboxStats: derived.volleyboxStats,
  };
}
