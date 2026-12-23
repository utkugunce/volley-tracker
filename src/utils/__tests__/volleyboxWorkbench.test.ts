// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Match, StandingItem } from "@/types/fixture";
import {
  buildVolleyboxExcelRows,
  buildVolleyboxWorkbenchData,
  detectStandingsAnomalies,
  formatMatchForVolleyboxCopy,
  formatSetScoresForVolleybox,
  getResolvedVolleyboxHallName,
  getResolvedVolleyboxTeamName,
  getVolleyboxTournamentMatchesUrl,
  toVolleyboxMatchesUrl,
} from "../volleyboxWorkbench";

function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: "m-1",
    city: "İstanbul",
    date: "2026-10-20",
    time: "14:00",
    hall: "TVF 50. Yıl Deniz Esinduy",
    category: "Genç Kızlar Süper Lig",
    age_group: "Genç",
    gender: "Kız",
    group: "A Grubu",
    match_no: "101",
    home_team: "VakıfBank",
    away_team: "Fenerbahçe",
    status: "upcoming",
    ...overrides,
  };
}

describe("volleyboxWorkbench utility", () => {
  it("formatSetScoresForVolleybox normalizes parentheses, colons, dashes, and spacing", () => {
    expect(formatSetScoresForVolleybox(["(25-18)", "22 : 25", "25 – 14"])).toBe("25-18, 22-25, 25-14");
    expect(formatSetScoresForVolleybox([])).toBe("");
    expect(formatSetScoresForVolleybox(undefined)).toBe("");
  });

  it("formatMatchForVolleyboxCopy resolves Volleybox names and includes date, score, sets, and hall", () => {
    const m = makeMatch({
      home_score: 3,
      away_score: 1,
      score: "3 - 1",
      status: "finished",
      set_scores: ["25-18", "22-25", "25-20", "25-19"],
    });
    const text = formatMatchForVolleyboxCopy(m, "İstanbul");
    expect(text).toContain("2026-10-20 14:00");
    expect(text).toContain("3-1 (25-18, 22-25, 25-20, 25-19)");
    expect(text).toContain("50. Yıl Deniz Esinduy Voleybol Salonu");
    expect(text).toContain(getResolvedVolleyboxTeamName("VakıfBank", m.category, "İstanbul"));
  });

  it("toVolleyboxMatchesUrl and getVolleyboxTournamentMatchesUrl produce editable /tr/.../matches URLs", () => {
    expect(toVolleyboxMatchesUrl("https://women.volleybox.net/istanbul-genc-kizlar-super-ligi-o35611")).toBe(
      "https://women.volleybox.net/tr/istanbul-genc-kizlar-super-ligi-o35611/matches"
    );
    expect(toVolleyboxMatchesUrl("https://women.volleybox.net/tr/istanbul-u18-o123/matches/")).toBe(
      "https://women.volleybox.net/tr/istanbul-u18-o123/matches"
    );
    expect(toVolleyboxMatchesUrl("")).toBeNull();

    const matchesUrl = getVolleyboxTournamentMatchesUrl("Genç Kızlar Süper Lig", "İstanbul");
    if (matchesUrl) {
      expect(matchesUrl).toContain("https://women.volleybox.net/tr/");
      expect(matchesUrl.endsWith("/matches")).toBe(true);
    }
  });

  it("getResolvedVolleyboxHallName resolves TVF hall to synced Volleybox arena name or curated mapping", () => {
    const dataset: Match[] = [
      makeMatch({
        id: "synced-hall",
        city: "İstanbul",
        hall: "Bahçelievler Hasan Doğan Spor Salonu",
        volleybox: {
          synced: true,
          vb_hall: "Hasan Doğan Spor Kompleksi",
        },
      }),
    ];

    expect(getResolvedVolleyboxHallName("Hasan Doğan S.S.", "İstanbul", dataset)).toBe(
      "Hasan Doğan Spor Kompleksi"
    );
    expect(getResolvedVolleyboxHallName("TVF 50. Yıl Deniz Esinduy", "İstanbul")).toBe(
      "50. Yıl Deniz Esinduy Voleybol Salonu"
    );
    expect(getResolvedVolleyboxHallName("Bilinmeyen Salon", "Ankara")).toBe("Bilinmeyen Salon");
    expect(getResolvedVolleyboxHallName("TBD", "İstanbul")).toBe("");
  });

  it("buildVolleyboxWorkbenchData classifies missingScores, discrepancies, unsynced, unmappedTeams", () => {
    const matches: Match[] = [
      // 1. Missing score in VB (TVF finished, VB synced but !has_score)
      makeMatch({
        id: "m-missing-score",
        date: "2026-10-19",
        status: "finished",
        home_score: 3,
        away_score: 0,
        score: "3 - 0",
        set_scores: ["25-15", "25-18", "25-14"],
        volleybox: {
          synced: true,
          match_id: 9001,
          url: "https://women.volleybox.net/m9001",
          has_score: false,
        },
      }),
      // 2. Discrepancy (date/time changed in TVF bulletin)
      makeMatch({
        id: "m-disc",
        date: "2026-10-22",
        time: "16:30",
        volleybox: {
          synced: true,
          match_id: 9002,
          url: "https://women.volleybox.net/m9002",
          has_score: false,
          vb_date: "2026-10-20",
          vb_time: "14:00",
          discrepancy: {
            has_diff: true,
            date_diff: true,
            time_diff: true,
            vb_date: "2026-10-20",
            vb_time: "14:00",
          },
        },
      }),
      // 3. Unsynced dated match with unmapped teams
      makeMatch({
        id: "m-unsynced",
        date: "2026-10-25",
        home_team: "X Bilinmeyen Kulüp A",
        away_team: "Y Bilinmeyen Kulüp B",
        volleybox: {
          synced: false,
        },
      }),
      // 4. TBD match should NOT be counted in unsynced queue
      makeMatch({
        id: "m-tbd",
        date: "TBD",
        home_team: "X Bilinmeyen Kulüp A",
        away_team: "VakıfBank",
      }),
    ];

    const result = buildVolleyboxWorkbenchData(matches, undefined, undefined, "2026-10-20");
    expect(result.missingScores.map((m) => m.id)).toEqual(["m-missing-score"]);
    expect(result.discrepancies.map((m) => m.id)).toEqual(["m-disc"]);
    expect(result.unsynced.map((m) => m.id)).toEqual(["m-unsynced"]);

    const unmappedNames = result.unmappedTeams.map((t) => t.teamName);
    expect(unmappedNames).toContain("X Bilinmeyen Kulüp A");
    expect(unmappedNames).toContain("Y Bilinmeyen Kulüp B");
    const xTeam = result.unmappedTeams.find((t) => t.teamName === "X Bilinmeyen Kulüp A");
    expect(xTeam?.matchCount).toBe(2);
    expect(xTeam?.volleyboxSearchUrl).toContain("https://women.volleybox.net/tr/search?q=");

    expect(result.counts.totalValidMatches).toBe(3);
    expect(result.counts.syncedMatches).toBe(2);
    expect(result.counts.syncPercent).toBe(67);
  });

  it("excludes bracket placeholders from unmapped teams and unsynced matches", () => {
    const matches = [
      makeMatch({ home_team: "Süper Lig 1-8 /4-5 Galibi", away_team: "Süper Lig 2-7/3-6 Mağlubu" }),
      makeMatch({ home_team: "SÜPERLİG 1. Sİ", away_team: "32 Bilinmeyen Spor Kulübü" }),
    ];

    const result = buildVolleyboxWorkbenchData(matches, undefined, undefined, "2026-10-20");

    expect(result.unmappedTeams.map((team) => team.teamName)).toEqual(["32 Bilinmeyen Spor Kulübü"]);
    expect(result.unsynced).toEqual([]);
  });

  it("resolves the Isparta U16 and Erzurum U18 fixture names against Volleybox", () => {
    const matches = [
      makeMatch({
        city: "Isparta", category: "Yıldız Kızlar Süper Lig",
        home_team: "32 Akademi Spor Kulübü A", away_team: "Gençlik Ve Spor İl Müdürlüğü",
      }),
      makeMatch({
        city: "Erzurum", category: "Genç Kızlar Süper Lig",
        home_team: "Erzurum GSİM SK", away_team: "EÜGSK",
      }),
    ];

    expect(buildVolleyboxWorkbenchData(matches).unmappedTeams).toEqual([]);
  });

  it("buildVolleyboxWorkbenchData excludes past-dated unscored matches from unsynced while keeping scored and today/future matches", () => {
    const matches: Match[] = [
      makeMatch({
        id: "past-unscored",
        date: "2026-10-19",
        volleybox: { synced: false },
      }),
      makeMatch({
        id: "past-scored",
        date: "2026-10-19",
        status: "finished",
        home_score: 3,
        away_score: 1,
        score: "3 - 1",
        volleybox: { synced: false },
      }),
      makeMatch({
        id: "today-unscored",
        date: "2026-10-20",
        volleybox: { synced: false },
      }),
      makeMatch({
        id: "future-unscored",
        date: "2026-10-21",
        volleybox: { synced: false },
      }),
    ];

    const result = buildVolleyboxWorkbenchData(matches, undefined, undefined, "2026-10-20");
    expect(result.unsynced.map((m) => m.id)).toEqual([
      "future-unscored",
      "today-unscored",
      "past-scored",
    ]);
  });

  it("groups missingScores, discrepancies, and unsynced by city and sorts newest to oldest within each city", () => {
    const matches: Match[] = [
      makeMatch({
        id: "ist-old",
        city: "İstanbul",
        date: "2026-10-10",
        status: "finished",
        home_score: 3,
        away_score: 0,
        score: "3 - 0",
        volleybox: { synced: true, has_score: false },
      }),
      makeMatch({
        id: "ank-old",
        city: "Ankara",
        date: "2026-10-12",
        status: "finished",
        home_score: 3,
        away_score: 1,
        score: "3 - 1",
        volleybox: { synced: true, has_score: false },
      }),
      makeMatch({
        id: "ist-new",
        city: "İstanbul",
        date: "2026-10-18",
        status: "finished",
        home_score: 3,
        away_score: 2,
        score: "3 - 2",
        volleybox: { synced: true, has_score: false },
      }),
      makeMatch({
        id: "ank-new",
        city: "Ankara",
        date: "2026-10-19",
        status: "finished",
        home_score: 3,
        away_score: 0,
        score: "3 - 0",
        volleybox: { synced: true, has_score: false },
      }),
    ];

    const result = buildVolleyboxWorkbenchData(matches, undefined, undefined, "2026-10-20");
    expect(result.missingScores.map((m) => m.id)).toEqual([
      "ank-old",
      "ank-new",
      "ist-old",
      "ist-new",
    ]);
  });

  it("sorts discrepancies by city, then Genç before Yıldız, then newest to oldest", () => {
    const matches: Match[] = [
      makeMatch({
        id: "ist-yildiz-new",
        city: "İstanbul",
        category: "Yıldız Kızlar Süper Lig",
        age_group: "Yıldız",
        date: "2026-10-20",
        volleybox: {
          synced: true,
          discrepancy: { has_diff: true, date_diff: true, vb_date: "2026-10-19" },
        },
      }),
      makeMatch({
        id: "ist-genc-old",
        city: "İstanbul",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        date: "2026-10-10",
        volleybox: {
          synced: true,
          discrepancy: { has_diff: true, time_diff: true, vb_time: "12:00" },
        },
      }),
      makeMatch({
        id: "ist-genc-new",
        city: "İstanbul",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        date: "2026-10-18",
        volleybox: {
          synced: true,
          discrepancy: { has_diff: true, time_diff: true, vb_time: "14:00" },
        },
      }),
      makeMatch({
        id: "ank-yildiz",
        city: "Ankara",
        category: "Yıldız Kızlar Süper Lig",
        age_group: "Yıldız",
        date: "2026-10-22",
        volleybox: {
          synced: true,
          discrepancy: { has_diff: true, date_diff: true, vb_date: "2026-10-21" },
        },
      }),
    ];

    const result = buildVolleyboxWorkbenchData(matches, undefined, undefined, "2026-10-01");
    expect(result.discrepancies.map((m) => m.id)).toEqual([
      "ank-yildiz",
      "ist-genc-new",
      "ist-genc-old",
      "ist-yildiz-new",
    ]);
  });

  it("sorts missingScores by city, then Genç before Yıldız, earliest date first and earliest time first", () => {
    const matches: Match[] = [
      makeMatch({
        id: "ist-yildiz",
        city: "İstanbul",
        category: "Yıldız Kızlar Süper Lig",
        age_group: "Yıldız",
        date: "2026-10-18",
        time: "10:00",
        status: "finished",
        home_score: 3,
        away_score: 0,
        score: "3 - 0",
        volleybox: { synced: true, has_score: false },
      }),
      makeMatch({
        id: "ist-genc-late-day",
        city: "İstanbul",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        date: "2026-10-19",
        time: "10:00",
        status: "finished",
        home_score: 3,
        away_score: 1,
        score: "3 - 1",
        volleybox: { synced: true, has_score: false },
      }),
      makeMatch({
        id: "ist-genc-late",
        city: "İstanbul",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        date: "2026-10-18",
        time: "18:30",
        status: "finished",
        home_score: 3,
        away_score: 1,
        score: "3 - 1",
        volleybox: { synced: true, has_score: false },
      }),
      makeMatch({
        id: "ist-genc-early",
        city: "İstanbul",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        date: "2026-10-18",
        time: "11:00",
        status: "finished",
        home_score: 3,
        away_score: 2,
        score: "3 - 2",
        volleybox: { synced: true, has_score: false },
      }),
    ];

    const result = buildVolleyboxWorkbenchData(matches, undefined, undefined, "2026-10-20");
    expect(result.missingScores.map((m) => m.id)).toEqual([
      "ist-genc-early",
      "ist-genc-late",
      "ist-genc-late-day",
      "ist-yildiz",
    ]);
  });

  it("excludes past-dated unscored matches from discrepancies until a score arrives", () => {
    const matches: Match[] = [
      makeMatch({
        id: "past-unscored-disc",
        city: "Kırıkkale",
        date: "2026-12-12",
        time: "16:00",
        status: "upcoming",
        home_score: null,
        away_score: null,
        volleybox: {
          synced: true,
          has_score: false,
          discrepancy: { has_diff: true, time_diff: true, vb_time: "14:00" },
        },
      }),
      makeMatch({
        id: "future-unscored-disc",
        city: "Kırıkkale",
        date: "2026-12-20",
        time: "16:00",
        status: "upcoming",
        home_score: null,
        away_score: null,
        volleybox: {
          synced: true,
          has_score: false,
          discrepancy: { has_diff: true, time_diff: true, vb_time: "14:00" },
        },
      }),
      makeMatch({
        id: "past-scored-disc",
        city: "Kırıkkale",
        date: "2026-12-12",
        time: "16:00",
        status: "finished",
        home_score: 3,
        away_score: 0,
        score: "3 - 0",
        volleybox: {
          synced: true,
          has_score: true,
          discrepancy: { has_diff: true, time_diff: true, vb_time: "14:00" },
        },
      }),
    ];

    const result = buildVolleyboxWorkbenchData(matches, undefined, undefined, "2026-12-17");
    expect(result.discrepancies.map((m) => m.id)).toEqual([
      "future-unscored-disc",
      "past-scored-disc",
    ]);
  });

  it("detectStandingsAnomalies flags forfeit groups and played/won mismatches", () => {
    const matches: Match[] = [
      makeMatch({
        id: "m-forfeit",
        city: "Ankara",
        category: "Genç Kızlar Süper Lig",
        group: "1. Grup",
        home_team: "Takım A",
        away_team: "Takım B",
        home_score: 3,
        away_score: 0,
        score: "3 - 0",
        set_scores: ["25-0", "25-0", "25-0"],
        status: "finished",
      }),
    ];

    const standings: Record<string, StandingItem[]> = {
      "Ankara - Genç Kızlar Süper Lig - 1. Grup": [
        {
          rank: 1,
          team: "Takım A",
          played: 2, // TVF table has 2, only 1 finished match scraped
          won: 2,
          lost: 0,
          points: 6,
          sets_won: 6,
          sets_lost: 0,
          set_ratio: "MAX",
          points_won: 150,
          points_lost: 0,
          point_ratio: "MAX",
          form: ["W", "W"],
        },
        {
          rank: 2,
          team: "Takım B",
          played: 1,
          won: 0,
          lost: 1,
          points: 0,
          sets_won: 0,
          sets_lost: 3,
          set_ratio: "0.00",
          points_won: 0,
          points_lost: 75,
          point_ratio: "0.00",
          form: ["L"],
        },
      ],
    };

    const anomalies = detectStandingsAnomalies(matches, standings);
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0].forfeitMatchCount).toBe(1);
    expect(anomalies[0].discrepancyTeams).toHaveLength(1);
    expect(anomalies[0].discrepancyTeams[0]).toMatchObject({
      team: "Takım A",
      tvfPlayed: 2,
      calcPlayed: 1,
    });
  });

  it("buildVolleyboxExcelRows skips leagues without volleybox_url or matches with unmapped teams", () => {
    const validMatch = makeMatch({
      id: "m-valid",
      city: "İstanbul",
      category: "Genç Kızlar Süper Lig",
      home_team: "VakıfBank U18",
      away_team: "Fenerbahçe U18",
    });
    const noLeagueUrlMatch = makeMatch({
      id: "m-no-league-url",
      city: "Bayburt",
      category: "Yıldız Kızlar Süper Lig",
      home_team: "2024 Rota Spor Kulübü U16",
      away_team: "Anadolu Basketbol Spor Kulübü U16",
    });
    const unmappedTeamMatch = makeMatch({
      id: "m-unmapped-team",
      city: "İstanbul",
      category: "Genç Kızlar Süper Lig",
      home_team: "VakıfBank U18",
      away_team: "Bilinmeyen Yeni Takım U18",
    });

    const { rows, skippedCount } = buildVolleyboxExcelRows(
      [validMatch, noLeagueUrlMatch, unmappedTeamMatch],
      [validMatch, noLeagueUrlMatch, unmappedTeamMatch]
    );

    expect(rows).toHaveLength(1);
    expect(skippedCount).toBe(2);
    expect(rows[0][3]).toBe("İstanbul Süper Ligi U18");
  });

  it("resolves city-scoped hall-mappings.json entries directly", () => {
    expect(getResolvedVolleyboxHallName("Bbbsk Fethiye Spor Salonu", "Bursa")).toBe(
      "Bursa Büyükşehir Belediyesi Fethiye Spor Salonu"
    );
    expect(getResolvedVolleyboxHallName("75. Yıl S.S.", "Niğde")).toBe(
      "Niğde 75. Yıl Spor Salonu"
    );
  });
});
