import fs from "fs";
import path from "path";
import { FixturesData, Match, StandingItem } from "@/types/fixture";
import { CITY_DATA_TTL_MS, readAllCityFiles, readCityFile } from "./cityFiles";
import { isMatchScored } from "./matchScoring";
import { getIstanbulDateString, isMatchPlayedOrScored } from "./calendar";

let cachedAllData: { data: FixturesData; timestamp: number } | null = null;

const SEASON_START = "2026-08-01";

/** Tüm illerin güncel sezon verisini tek veri kümesinde birleştirir; hiç maç yoksa null. */
function mergeAllCities(): FixturesData | null {
  const matches: Match[] = [];
  const standings: Record<string, StandingItem[]> = {};
  const categories = new Set<string>(["Tümü"]);
  const halls = new Set<string>(["Tümü"]);
  let updatedAt = new Date(0).toISOString();

  for (const { slug, data } of readAllCityFiles()) {
    const cityName = data.city || slug;
    const cityMatches = Array.isArray(data.matches) ? data.matches : [];

    // Yalnızca eski sezon maçı olan il tamamen atlanır
    if (cityMatches.length > 0 && !cityMatches.some((m) => m.date && m.date >= SEASON_START)) continue;

    if (data.updated_at && data.updated_at > updatedAt) updatedAt = data.updated_at;
    for (const m of cityMatches) {
      if (m.date && m.date < SEASON_START) continue;
      matches.push(m.city ? m : { ...m, city: cityName });
      if (m.category) categories.add(m.category);
      if (m.hall) halls.add(m.hall);
    }
    for (const [key, table] of Object.entries(data.standings || {})) standings[`${cityName} - ${key}`] = table;
  }

  if (matches.length === 0) return null;
  return {
    city: "Tüm İller",
    title: "TVF Türkiye Geneli Genç & Yıldız Kızlar Süper Lig",
    updated_at: updatedAt,
    total_matches: matches.length,
    source: "TVF İl Temsilcilikleri",
    filters: {
      categories: Array.from(categories),
      age_groups: ["Tümü", "Genç", "Yıldız"],
      genders: ["Kız"],
      halls: Array.from(halls),
    },
    matches,
    standings,
  };
}

/**
 * Sunucu tarafında (SSR/SSG) fikstür ve puan durumu verilerini yükler.
 * Belirli bir il slug'ı verilirse o ilin dosyasını, verilmezse ("all") 81 ilin
 * birleştirilmiş veritabanını döndürür. Bellek önbelleği ile disk I/O yükünü minimize eder.
 */
export function getInitialFixtures(citySlug?: string): FixturesData {
  const now = Date.now();
  try {
    // 1. Belirli bir il istendiyse doğrudan o ilin verisini döndür (gizli iller atlanır)
    if (citySlug && citySlug !== "all" && citySlug !== "Tüm İller") {
      const sanitizedSlug = citySlug.toLowerCase().replace(/[^a-z0-9_-]/g, "");
      const cityFile = readCityFile(sanitizedSlug);
      if (cityFile) return cityFile as FixturesData;
      // A missing city must never receive another city's fallback matches.
      return {
        city: citySlug, updated_at: new Date(0).toISOString(), total_matches: 0,
        source: "TVF İl Temsilcilikleri", matches: [], standings: {},
        filters: { categories: ["Tümü"], age_groups: ["Tümü"], genders: ["Kız"], halls: ["Tümü"] },
      };
    }

    // 2. Tüm İller için önbellek kontrolü
    if (!citySlug || citySlug === "all" || citySlug === "Tüm İller") {
      if (cachedAllData && now - cachedAllData.timestamp < CITY_DATA_TTL_MS) {
        return cachedAllData.data;
      }
    }

    // 3. Tüm İller: il dosyalarını birleştir
    const merged = mergeAllCities();
    if (merged) {
      cachedAllData = { data: merged, timestamp: now };
      return merged;
    }

    // 4. Klasörde maç yoksa veya okunamazsa data/fixtures.json yedeğini oku (geçici fallback)
    const filePath = path.join(process.cwd(), "data", "fixtures.json");
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf-8");
      const parsed = JSON.parse(content);
      console.warn("JSON fallback kullanılıyor - Supabase birincil kaynak olmalı");
      return parsed;
    }
  } catch (e) {
    console.error("Fikstür verisi yüklenemedi:", e);
  }

  // 5. Nihai güvenli fallback
  return {
    city: "Tüm İller",
    title: "TVF Türkiye Geneli Genç & Yıldız Kızlar Süper Lig",
    updated_at: new Date(0).toISOString(),
    total_matches: 0,
    source: "TVF İl Temsilcilikleri",
    filters: {
      categories: ["Tümü", "Genç Kızlar Süper Lig", "Yıldız Kızlar Süper Lig"],
      age_groups: ["Tümü", "Genç", "Yıldız"],
      genders: ["Kız"],
      halls: [],
    },
    matches: [],
  };
}

export function getInitialResults(citySlug?: string, resolved?: FixturesData): FixturesData {
  const data = resolved ?? getInitialFixtures(citySlug);
  // Tek bir şehir ise veriyi kırpmaya gerek yok, il dosyası zaten hafif (20-100 maç)
  if (citySlug && citySlug !== "all") {
    return data;
  }
  // Türkiye geneli için: Sonuçlanan maçlar + dün ve bugünün tüm maçları (skor bekleyenler dahil) + tarihi geçmiş maçlar
  const todayIso = getIstanbulDateString(0);
  const yesterdayIso = getIstanbulDateString(1);
  return {
    ...data,
    matches: data.matches.filter(
      (m) =>
        isMatchScored(m) ||
        m.status === "finished" ||
        m.date === yesterdayIso ||
        m.date === todayIso ||
        isMatchPlayedOrScored(m, todayIso)
    ),
  };
}

/**
 * Anasayfa (/) ilk açılışını hızlandırmak ve mobil TBT / LCP darboğazını çözmek için
 * hafifletilmiş başlangıç verisi döndürür. 81 ilin tüm veritabanı (1+ MB JSON) yerine
 * sadece bugün/dün maçlarını, son biten 16 maçı, en yakın 16 maçı ve grup liderlerini içerir.
 * Tam veri kullanıcı diğer sekmelere geçtiğinde veya il seçtiğinde arka planda yüklenir.
 */
export function getInitialHomeFixtures(resolved?: FixturesData): FixturesData {
  const full = resolved ?? getInitialFixtures("all");
  const todayIso = getIstanbulDateString(0);
  const yesterdayIso = getIstanbulDateString(1);

  // 1. Bugün ve dünün maçları
  const todayAndYesterday = full.matches.filter(
    (m) => m.date === todayIso || m.date === yesterdayIso
  );

  // 2. En son biten 16 maç
  const allScoredMatches = full.matches.filter(isMatchScored);
  const scored = allScoredMatches
    .sort((a, b) => (b.date && a.date ? b.date.localeCompare(a.date) : 0))
    .slice(0, 16);

  // 3. En yakın yaklaşan 16 maç
  const upcoming = full.matches
    .filter((m) => !isMatchScored(m) && m.date && m.date > todayIso)
    .sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0))
    .slice(0, 16);

  // 4. Volleybox operatör kuyruğundan acil öğeler (Skoru eksik & Değişiklik olanlar)
  const vbMissingScores = allScoredMatches
    .filter((m) => m.volleybox?.synced && !m.volleybox?.has_score)
    .sort((a, b) => (b.date && a.date ? b.date.localeCompare(a.date) : 0))
    .slice(0, 15);

  const vbDiscrepancies = full.matches
    .filter((m) => m.volleybox?.synced && m.volleybox?.discrepancy?.has_diff)
    .sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0))
    .slice(0, 15);

  // ID'ye göre tekilleştir
  const matchMap = new Map<string, Match>();
  [...todayAndYesterday, ...scored, ...upcoming, ...vbMissingScores, ...vbDiscrepancies].forEach((m) => {
    if (m && m.id) matchMap.set(m.id, m);
  });

  // Tüm benzersiz takım adları (Spotlight Arama ve Kulübüm widget'ı için)
  const teamsSet = new Set<string>();
  for (const m of full.matches) {
    if (m.home_team) teamsSet.add(m.home_team);
    if (m.away_team) teamsSet.add(m.away_team);
  }
  const allTeams = Array.from(teamsSet).sort((a, b) => a.localeCompare(b, "tr"));

  // Grup liderleri (her gruptan sadece ilk sıradaki takım)
  const homeStandings: Record<string, StandingItem[]> = {};
  if (full.standings) {
    for (const [k, v] of Object.entries(full.standings)) {
      if (Array.isArray(v) && v.length > 0) {
        homeStandings[k] = [v[0]];
      }
    }
  }

  return {
    ...full,
    scored_matches: allScoredMatches.length,
    results_count: full.matches.filter(m => isMatchPlayedOrScored(m, todayIso)).length,
    all_teams: allTeams,
    matches: Array.from(matchMap.values()),
    standings: homeStandings,
  };
}
