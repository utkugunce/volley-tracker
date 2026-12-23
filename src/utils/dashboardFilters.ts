import type { Match, FixturesData } from "@/types/fixture";
import { isMatchOverdueForScore, compareMatchDateTime, getIstanbulDateString, isMatchPlayedOrScored } from "@/utils/calendar";
import { formatGroupName, formatLeagueCategoryTitle } from "@/utils/grouping";
import { AGE_CATEGORIES, classifyAgeCategory } from "@/utils/leagueHierarchy";
import { trLower, trIncludes } from "@/utils/turkishLocale";
import { isMatchScored } from "@/utils/matchScoring";

export type VolleyboxFilter = "all" | "synced" | "scored" | "unscored" | "missing_score" | "unsynced" | "discrepancy";

export type FixtureSection = {
  title: string;
  subTitle: string;
  city?: string;
  matches: Match[];
};

export type FixtureCityGroup = {
  city: string;
  totalMatches: number;
  sections: FixtureSection[];
};

export type VolleyboxStats = {
  total: number;
  synced: number;
  scored: number;
  unscored: number;
  missingScore: number;
  unsynced: number;
  discrepancy: number;
  percent: number;
};

export function matchesLeagueFilter(match: Match, filter: string): boolean {
  if (filter === "Tümü") return true;
  const category = AGE_CATEGORIES.find((item) => filter.startsWith(item.label));
  if (category) {
    if (classifyAgeCategory(match) !== category.key) return false;
    const groupFilter = filter.slice(category.label.length).trim();
    return !groupFilter || trIncludes(formatGroupName(match.group), groupFilter);
  }

  return [match.category || "", match.age_group || "", match.group || ""].some((value) => trIncludes(value, filter));
}

/** Yerel takvim gününü `YYYY-MM-DD` olarak döndürür (offsetDays gün öncesi). */
export function computeLocalDateString(offsetDays = 0): string {
  return getIstanbulDateString(offsetDays);
}

/** Saha alanı henüz belli olmayan ("Açıklanacak") maçları tespit eder. */
export function isUnannouncedHall(hall?: string | null): boolean {
  if (!hall) return false;
  const normalized = trLower(hall.trim());
  return normalized.includes("açıklanacak") || normalized.includes("aciklanacak");
}

/** Geçmiş tarihli olup henüz skoru girilmemiş maçlar Volleybox'a girilemediği için Girilmedi filtresinden çıkarılır. */
export function isPastUnscoredMatch(match: Match, todayStr?: string): boolean {
  if (!match.date || match.date === "TBD" || !todayStr) return false;
  return match.date < todayStr && !isMatchScored(match);
}

/** Volleybox senkronizasyon ve skor istatistikleri (tek geçiş). */
export function computeVolleyboxStats(matches: Match[], todayStr: string): VolleyboxStats {
  let total = 0;
  let synced = 0;
  let scored = 0;
  let unscored = 0;
  let missingScore = 0;
  let discrepancy = 0;
  let unsynced = 0;

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    if (!m.date || m.date === "TBD") continue;
    total++;

    const vb = m.volleybox;
    if (vb?.synced) {
      synced++;
      if (vb.has_score) {
        scored++;
      } else {
        if (isMatchOverdueForScore(vb.vb_date || m.date, todayStr)) {
          unscored++;
        }
        if (isMatchScored(m)) {
          missingScore++;
        }
      }
      // Değişenler: İl bülteninde tarihi, saati veya salonu değişen maçlar (oynanmış/sonucu olan maçlar hariç)
      if (vb.discrepancy?.has_diff && !isMatchScored(m) && m.status !== "finished") {
        discrepancy++;
      }
    } else if (!isUnannouncedHall(m.hall) && !isPastUnscoredMatch(m, todayStr)) {
      unsynced++;
    }
  }

  const percent = total > 0 ? Math.round((synced / total) * 100) : 0;
  return { total, synced, scored, unscored, missingScore, unsynced, discrepancy, percent };
}

export interface FixtureFilterOptions {
  showOnlyFavorites: boolean;
  favorites: string[];
  selectedCategory: string;
  selectedDate: string;
  statusFilter: string;
  selectedHall: string;
  searchQuery: string;
  volleyboxFilter: VolleyboxFilter;
  todayStr: string;
}

/** Fikstür sekmesi için filtrelenmiş maç listesi. */
export function filterFixtureMatches(matches: Match[], opts: FixtureFilterOptions): Match[] {
  const {
    showOnlyFavorites,
    favorites,
    selectedCategory,
    selectedDate,
    statusFilter,
    selectedHall,
    searchQuery,
    volleyboxFilter,
    todayStr,
  } = opts;

  const favoritesSet = showOnlyFavorites ? new Set(favorites) : null;
  const normalizedQuery = trLower(searchQuery).trim();

  return matches.filter((m) => {
    // 1. Favoriler
    if (favoritesSet && !favoritesSet.has(m.id)) {
      return false;
    }

    // 2. Kategori / Lig
    if (!matchesLeagueFilter(m, selectedCategory)) return false;

    // 3. Tarih
    if (selectedDate !== "all" && m.date !== selectedDate) {
      return false;
    }

    // 4. Durum (HEPSİ / OYNANACAK / BİTENLER)
    if (statusFilter === "upcoming" && m.status === "finished") return false;
    if (statusFilter === "finished" && m.status !== "finished") return false;

    // 5. Salon
    if (selectedHall !== "Tümü" && m.hall !== selectedHall) {
      return false;
    }

    // 6. Arama
    if (normalizedQuery) {
      const matchText = `${m.home_team} ${m.away_team} ${m.hall} ${m.category} ${m.match_no} ${m.city || ""}`;
      if (!trIncludes(matchText, normalizedQuery)) {
        return false;
      }
    }

    // 7. Volleybox Senkronizasyon ve Skor Filtresi
    if (volleyboxFilter === "synced" && !m.volleybox?.synced) {
      return false;
    }
    if (volleyboxFilter === "scored" && (!m.volleybox?.synced || !m.volleybox?.has_score)) {
      return false;
    }
    // Skorsuz: Maç günü geçmiş olmasına rağmen Volleybox'a skor girilmemiş olanlar (O gün olan maçlar hariç)
    if (
      volleyboxFilter === "unscored" &&
      (!m.volleybox?.synced || m.volleybox?.has_score || !isMatchOverdueForScore(m.volleybox?.vb_date || m.date, todayStr))
    ) {
      return false;
    }
    // Skoru Girilmedi: TVF'de skoru girilmiş, Volleybox'ta eşleşmiş ancak Volleybox'ta skoru girilmemiş olanlar
    if (
      volleyboxFilter === "missing_score" &&
      (!isMatchScored(m) || !m.volleybox?.synced || m.volleybox?.has_score)
    ) {
      return false;
    }
    // Değişenler: İl temsilciliği bülteninde tarih, saat veya salonu değişenler (oynanmış/sonucu olan maçlar hariç)
    if (
      volleyboxFilter === "discrepancy" &&
      (!m.volleybox?.synced || !m.volleybox?.discrepancy?.has_diff || isMatchScored(m) || m.status === "finished")
    ) {
      return false;
    }
    if (
      volleyboxFilter === "unsynced" &&
      (m.volleybox?.synced || isUnannouncedHall(m.hall) || isPastUnscoredMatch(m, todayStr))
    ) {
      return false;
    }

    return true;
  });
}

export interface ResultFilterOptions {
  selectedResultDate: string;
  resultsSubTab: "all" | "yesterday";
  yesterdayStr: string;
  todayStr?: string;
  showOnlyFavorites: boolean;
  favorites: string[];
  selectedCategory: string;
  selectedHall: string;
  searchQuery: string;
  volleyboxFilter: VolleyboxFilter;
}

/** Sadece skoru/sonucu olan veya seçili tarihte oynanmış maçlar için filtrelenmiş liste. */
export function filterResultMatches(matches: Match[], opts: ResultFilterOptions): Match[] {
  const {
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
  } = opts;

  const favoritesSet = showOnlyFavorites ? new Set(favorites) : null;
  const normalizedQuery = trLower(searchQuery).trim();

  return matches.filter((m) => {
    // Sonuçlar sekmesinde belirli bir tarih seçildiyse ("yesterday" alt sekmesi veya tarih şeridinden herhangi bir tarih):
    // O tarihte oynanmış maçlar henüz skoru girilmemiş olsa bile skorsuz ("Skor Bekleniyor") olarak gösterilir.
    if (resultsSubTab === "yesterday") {
      if (m.date !== yesterdayStr) return false;
    } else if (selectedResultDate !== "all") {
      if (m.date !== selectedResultDate) return false;
    } else {
      // "all" (Tüm Sonuçlar) modunda skoru olan maçları listele
      if (!isMatchPlayedOrScored(m, todayStr)) return false;
    }

    if (favoritesSet && !favoritesSet.has(m.id)) {
      return false;
    }

    if (!matchesLeagueFilter(m, selectedCategory)) return false;

    if (selectedHall !== "Tümü" && m.hall !== selectedHall) {
      return false;
    }

    if (normalizedQuery) {
      const matchText = `${m.home_team} ${m.away_team} ${m.hall} ${m.category} ${m.match_no} ${m.city || ""}`;
      if (!trIncludes(matchText, normalizedQuery)) {
        return false;
      }
    }

    if (volleyboxFilter === "synced" && !m.volleybox?.synced) {
      return false;
    }
    if (volleyboxFilter === "scored" && (!m.volleybox?.synced || !m.volleybox?.has_score)) {
      return false;
    }
    if (
      volleyboxFilter === "missing_score" &&
      (!isMatchScored(m) || !m.volleybox?.synced || m.volleybox?.has_score)
    ) {
      return false;
    }
    if (
      volleyboxFilter === "unsynced" &&
      (m.volleybox?.synced || isUnannouncedHall(m.hall) || isPastUnscoredMatch(m, todayStr))
    ) {
      return false;
    }
    if (volleyboxFilter === "discrepancy") {
      return false;
    }

    return true;
  });
}

/**
 * Lig & Gruba göre grupla (Genç Kızlar Süper Lig - A Grubu, B Grubu vb.)
 * Tüm İller seçildiğinde il adı yazılır ve iller ayrılır.
 */
export function groupMatchesIntoSections(
  filteredMatches: Match[],
  isAllCities: boolean,
  dataCity: string | undefined
): FixtureSection[] {
  const sections: { [key: string]: FixtureSection } = {};

  filteredMatches.forEach((m) => {
    const matchCity = m.city || dataCity || "Genel";
    const formattedGroup = formatGroupName(m.group);
    const hasGroup = formattedGroup !== "Tek Grup" && formattedGroup !== "";
    const leagueTitle = formatLeagueCategoryTitle(m.category, m.age_group, matchCity);
    const groupKey = isAllCities
      ? `${matchCity}::${leagueTitle}${hasGroup ? ` - ${formattedGroup}` : ""}`
      : `${leagueTitle}${hasGroup ? ` - ${formattedGroup}` : ""}`;

    if (!sections[groupKey]) {
      sections[groupKey] = {
        title: leagueTitle,
        subTitle: hasGroup ? formattedGroup : "",
        city: matchCity,
        matches: [],
      };
    }
    sections[groupKey].matches.push(m);
  });

  // Her bölümün maçlarını tarih ve saat sırasına göre diz (Erken saatteki maç her zaman ilk)
  Object.values(sections).forEach((sec) => {
    sec.matches.sort((m1, m2) => compareMatchDateTime(m1, m2, "asc"));
  });

  // Grupları her zaman kesin sırala: Tüm iller modunda önce Şehir, sonra Kategori ve Grup
  return Object.values(sections).sort((a, b) => {
    if (isAllCities) {
      const cityComp = (a.city || "").localeCompare(b.city || "", "tr");
      if (cityComp !== 0) return cityComp;
    }
    // 1. Kategori / Lig sıralaması
    const catComp = (a.title || "").localeCompare(b.title || "", "tr", { numeric: true });
    if (catComp !== 0) return catComp;

    // 2. Grup adı sıralaması: A Grubu, B Grubu, C Grubu... (Türkçe ve nümerik duyarlı)
    return (a.subTitle || "").localeCompare(b.subTitle || "", "tr", { numeric: true });
  });
}

/** Fikstür bölümlerini illere göre grupla (Her ilin altında lig ve grup tabloları). */
export function groupSectionsByCity(
  groupedSections: FixtureSection[],
  dataCity: string | undefined
): FixtureCityGroup[] {
  const map = new Map<string, FixtureCityGroup>();

  groupedSections.forEach((sec) => {
    const cityName = sec.city || dataCity || "Genel";
    if (!map.has(cityName)) {
      map.set(cityName, {
        city: cityName,
        totalMatches: 0,
        sections: [],
      });
    }
    const group = map.get(cityName)!;
    group.totalMatches += sec.matches.length;
    group.sections.push(sec);
  });

  return Array.from(map.values()).sort((a, b) => a.city.localeCompare(b.city, "tr"));
}

/** Seçili kategoriye göre puan durumu tablolarını süz. */
export function filterStandingsByCategory(
  standings: FixturesData["standings"],
  selectedCategory: string
) {
  const entries = Object.entries(standings || {});
  if (selectedCategory === "Tümü") return Object.fromEntries(entries);
  const category = AGE_CATEGORIES.find((item) => selectedCategory.startsWith(item.label));
  return Object.fromEntries(entries.filter(([key]) => {
    if (!category) return trIncludes(key, selectedCategory);
    const categoryTerms: Record<string, string> = {
      genc: "genç",
      yildiz: "yıldız",
      kucuk: "küçük",
      midi: "midi",
      erkek: "erkek",
      diger: "",
    };
    if (category.key === "diger" && ["genç", "yıldız", "küçük", "midi", "erkek"].some((term) => trIncludes(key, term))) {
      return false;
    }
    if (categoryTerms[category.key] && !trIncludes(key, categoryTerms[category.key])) return false;
    const groupFilter = selectedCategory.slice(category.label.length).trim();
    return !groupFilter || trIncludes(key, groupFilter);
  }));
}
