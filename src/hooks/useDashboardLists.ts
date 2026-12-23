import { useMemo } from "react";
import type { FixturesData } from "@/types/fixture";
import { groupResultsByCityAndLeague, type CityResultGroup } from "@/utils/grouping";
import {
  filterFixtureMatches,
  filterResultMatches,
  filterStandingsByCategory,
  groupMatchesIntoSections,
  groupSectionsByCity,
} from "@/utils/dashboardFilters";
import type { DashboardFilters } from "@/hooks/useDashboardFilters";
import type { AppMainTab } from "@/utils/dashboardRoutes";

interface UseDashboardListsOptions {
  data: FixturesData;
  filters: DashboardFilters;
  favorites: string[];
  todayStr: string;
  yesterdayStr: string;
  isAllCities: boolean;
  activeMainTab?: AppMainTab;
}

const EMPTY_LIST: never[] = [];
const EMPTY_STANDINGS: Record<string, never[]> = {};

/** Fikstür / Sonuçlar / Puan Durumu sekmeleri için filtrelenmiş ve gruplanmış listeler. */
export function useDashboardLists({
  data,
  filters,
  favorites,
  todayStr,
  yesterdayStr,
  isAllCities,
  activeMainTab,
}: UseDashboardListsOptions) {
  const needsFixtures = !activeMainTab || activeMainTab === "fixtures";
  const needsResults = !activeMainTab || activeMainTab === "results";
  const needsStandings = !activeMainTab || activeMainTab === "standings";
  const {
    showOnlyFavorites,
    selectedCategory,
    selectedDate,
    statusFilter,
    selectedHall,
    searchQuery,
    volleyboxFilter,
    selectedResultDate,
    resultsSubTab,
  } = filters;

  // Filtrelenmiş Maç Listesi
  const filteredMatches = useMemo(() => {
    if (!needsFixtures) return EMPTY_LIST;
    return filterFixtureMatches(data?.matches || [], {
      showOnlyFavorites,
      favorites,
      selectedCategory,
      selectedDate,
      statusFilter,
      selectedHall,
      searchQuery,
      volleyboxFilter,
      todayStr,
    });
  }, [needsFixtures, data, showOnlyFavorites, favorites, selectedCategory, selectedDate, statusFilter, selectedHall, searchQuery, volleyboxFilter, todayStr]);

  // Lig & Gruba göre grupla (Genç Kızlar Süper Lig - A Grubu, B Grubu vb.)
  // Tüm İller seçildiğinde görseldeki yere il adı yazılır ve iller ayrılır
  const groupedSections = useMemo(
    () => (needsFixtures ? groupMatchesIntoSections(filteredMatches, isAllCities, data?.city) : EMPTY_LIST),
    [needsFixtures, filteredMatches, isAllCities, data?.city]
  );

  // Fikstür maçlarını illere göre grupla (Her ilin altında lig ve grup tabloları)
  const fixturesByCity = useMemo(
    () => (needsFixtures ? groupSectionsByCity(groupedSections, data?.city) : EMPTY_LIST),
    [needsFixtures, groupedSections, data?.city]
  );

  // Sadece skoru/sonucu olan maçlar için filtrelenmiş liste
  const filteredResultMatches = useMemo(() => {
    if (!needsResults) return EMPTY_LIST;
    return filterResultMatches(data?.matches || [], {
      selectedResultDate,
      resultsSubTab,
      yesterdayStr,
      todayStr,
      showOnlyFavorites,
      favorites,
      selectedCategory,
      selectedHall,
      searchQuery,
      volleyboxFilter,
    });
  }, [needsResults, data, selectedResultDate, resultsSubTab, yesterdayStr, todayStr, showOnlyFavorites, favorites, selectedCategory, selectedHall, searchQuery, volleyboxFilter]);

  // Sonuçlar için Şehir ve Lig bazlı hiyerarşik gruplama (İzmir başlığı altında U18 / U16 ve A Grubu / B Grubu)
  const resultsByCityAndLeague = useMemo<CityResultGroup[]>(() => {
    if (!needsResults) return EMPTY_LIST;
    return groupResultsByCityAndLeague(filteredResultMatches, data?.city);
  }, [needsResults, filteredResultMatches, data?.city]);

  // Sonuçlar sekmesi il / lig anahtarları
  const resultCityKeys = useMemo(
    () => (needsResults ? resultsByCityAndLeague.map((c) => c.city) : EMPTY_LIST),
    [needsResults, resultsByCityAndLeague]
  );
  const allResultLeagueKeys = useMemo(() => {
    if (!needsResults) return EMPTY_LIST;
    const keys: string[] = [];
    resultsByCityAndLeague.forEach((c) => {
      c.leagues.forEach((l) => {
        keys.push(`${c.city}::${l.categoryKey}`);
      });
    });
    return keys;
  }, [needsResults, resultsByCityAndLeague]);

  // Fikstür sekmesi il / lig anahtarları
  const fixtureCityKeys = useMemo(
    () => (needsFixtures ? fixturesByCity.map((c) => c.city) : EMPTY_LIST),
    [needsFixtures, fixturesByCity]
  );
  const allFixtureLeagueKeys = useMemo(() => {
    if (!needsFixtures) return EMPTY_LIST;
    const keys: string[] = [];
    fixturesByCity.forEach((c) => {
      c.sections.forEach((sec) => {
        keys.push(`${c.city}::${sec.title}::${sec.subTitle || ""}`);
      });
    });
    return keys;
  }, [needsFixtures, fixturesByCity]);

  const activeStandings = useMemo(
    () => (needsStandings ? filterStandingsByCategory(data?.standings, selectedCategory) : EMPTY_STANDINGS),
    [needsStandings, data?.standings, selectedCategory]
  );

  return {
    groupedSections,
    fixturesByCity,
    filteredResultMatches,
    resultsByCityAndLeague,
    resultCityKeys,
    allResultLeagueKeys,
    fixtureCityKeys,
    allFixtureLeagueKeys,
    activeStandings,
  };
}
