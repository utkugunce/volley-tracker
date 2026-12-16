// @vitest-environment node
import { describe, it, expect } from "vitest";
import { buildXlsxBytes } from "../xlsxWriter";
import {
  buildVolleyboxExcelRows,
  getVolleyboxTournamentName,
  mapGroupToVolleyboxRound,
  VOLLEYBOX_EXCEL_HEADERS,
} from "../volleyboxWorkbench";
import type { Match } from "@/types/fixture";

describe("Volleybox Excel exporter", () => {
  it("strips season suffix from tournament names", () => {
    expect(getVolleyboxTournamentName("Genç Kızlar Süper Lig", "İstanbul")).toBe("İstanbul Süper Ligi U18");
    expect(getVolleyboxTournamentName("Yıldız Kızlar Süper Lig", "Rize")).toBe("Rize Süper Ligi U16");
  });

  it("maps Turkish groups to official Volleybox Round options", () => {
    expect(mapGroupToVolleyboxRound("1. Grup", "Genç Kızlar Süper Lig", true)).toBe("1st round");
    expect(mapGroupToVolleyboxRound("B Grubu", "Genç Kızlar Süper Lig", false)).toBe("Group B");
    expect(mapGroupToVolleyboxRound("A Grb.", "Yıldız Kızlar Süper Lig", false)).toBe("Group A");
    expect(mapGroupToVolleyboxRound("Samandağ D Grb.", "Yıldız Kızlar Süper Lig", false)).toBe("Group D");
    expect(mapGroupToVolleyboxRound("Erzin G Grb.", "Yıldız Kızlar Süper Lig", false)).toBe("Group G");
    expect(mapGroupToVolleyboxRound("Çeyrek Final", "Genç Kızlar Süper Lig", false)).toBe("Quarter Final");
    expect(mapGroupToVolleyboxRound("Çeyrek Final A Grubu", "Genç Kızlar Süper Lig", false)).toBe("Quarter Final - Group A");
    expect(mapGroupToVolleyboxRound("Yarı Final A Grubu", "Genç Kızlar Süper Lig", false)).toBe("Semi Final - Group A");
    expect(mapGroupToVolleyboxRound("Yarı Final F Grubu", "Yıldız Kızlar Süper Lig", false, false, "Bursa")).toBe("Semi Final - Group A");
    expect(mapGroupToVolleyboxRound("Yarı Final G Grubu", "Yıldız Kızlar Süper Lig", false, false, "Bursa")).toBe("Semi Final - Group B");
    expect(mapGroupToVolleyboxRound("Yarı Final E Grubu", "Genç Kızlar Süper Lig", false, false, "Bursa")).toBe("Semi Final - Group A");
    expect(mapGroupToVolleyboxRound("Yarı Final F Grubu", "Genç Kızlar Süper Lig", false, false, "Bursa")).toBe("Semi Final - Group B");
    expect(mapGroupToVolleyboxRound("Klasman A Grubu", "Yıldız Kızlar Süper Lig", false)).toBe("Classification - Group A");
    expect(mapGroupToVolleyboxRound("Klasman C Grubu", "Yıldız Kızlar Süper Lig", false)).toBe("Classification - Group C");
    expect(mapGroupToVolleyboxRound("Final", "Genç Kızlar Süper Lig", false)).toBe("final");
    expect(mapGroupToVolleyboxRound("Final Grubu", "Genç Kızlar Süper Lig", false)).toBe("Final Round");
    expect(mapGroupToVolleyboxRound("Final Etabı", "Genç Kızlar Süper Lig", false, false, "Manisa")).toBe("Final Round");
    expect(mapGroupToVolleyboxRound("Final Grubu", "Genç Kızlar Süper Lig", false, true)).toBe("final");
    expect(mapGroupToVolleyboxRound("12. Hafta", "Vodafone Sultanlar Ligi", false)).toBe("regular season - 12nd round");
  });

  it("builds Volleybox Excel rows with resolved arena and sets", () => {
    const syncedHistoryMatch: Match = {
      id: "ist-1",
      city: "İstanbul",
      date: "2026-10-01",
      time: "18:00",
      hall: "Tozkoparan Ss",
      category: "Genç Kızlar Süper Lig",
      age_group: "Genç",
      gender: "Kız",
      group: "A Grubu",
      match_no: "1",
      home_team: "Fenerbahçe U18",
      away_team: "Eczacıbaşı U18",
      score: "3 - 1",
      home_score: 3,
      away_score: 1,
      set_scores: ["25-20", "20-25", "25-18", "25-21"],
      status: "finished",
      volleybox: {
        synced: true,
        vb_hall: "Tozkoparan Spor Salonu",
      },
    };

    const unsyncedPlayed: Match = {
      id: "ist-2",
      city: "İstanbul",
      date: "2026-11-21",
      time: "19:30",
      hall: "Tozkoparan Ss",
      category: "Genç Kızlar Süper Lig",
      age_group: "Genç",
      gender: "Kız",
      group: "B Grubu",
      match_no: "2",
      home_team: "Galatasaray U18",
      away_team: "VakıfBank U18",
      score: "3 - 0",
      home_score: 3,
      away_score: 0,
      set_scores: ["25-15", "25-18", "25-20"],
      status: "finished",
      volleybox: { synced: false },
    };

    const unsyncedUpcoming: Match = {
      id: "ist-3",
      city: "İstanbul",
      date: "2026-11-29",
      time: "--:--",
      hall: "Tozkoparan Ss",
      category: "Genç Kızlar Süper Lig",
      age_group: "Genç",
      gender: "Kız",
      group: "B Grubu",
      match_no: "3",
      home_team: "VakıfBank U18",
      away_team: "Galatasaray U18",
      score: "- : -",
      home_score: null,
      away_score: null,
      set_scores: [],
      status: "upcoming",
      volleybox: { synced: false },
    };

    const { rows, skippedCount } = buildVolleyboxExcelRows(
      [unsyncedPlayed, unsyncedUpcoming],
      [syncedHistoryMatch, unsyncedPlayed, unsyncedUpcoming],
      "İstanbul"
    );

    expect(skippedCount).toBe(0);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual([
      "Women",
      "2026-11-21",
      "19:30:00",
      "İstanbul Süper Ligi U18",
      "2026/27",
      "Group B",
      "Galatasaray U18",
      "VakıfBank U18",
      3,
      0,
      "Tozkoparan Spor Salonu",
    ]);
    expect(rows[1]).toEqual([
      "Women",
      "2026-11-29",
      null,
      "İstanbul Süper Ligi U18",
      "2026/27",
      "Group B",
      "VakıfBank U18",
      "Galatasaray U18",
      null,
      null,
      "Tozkoparan Spor Salonu",
    ]);

    const xlsxBytes = buildXlsxBytes("Matches", VOLLEYBOX_EXCEL_HEADERS, rows);
    // Standard PKZIP header + OOXML entries
    expect(xlsxBytes[0]).toBe(0x50);
    expect(xlsxBytes[1]).toBe(0x4b);
    const text = new TextDecoder().decode(xlsxBytes);
    expect(text).toContain('name="Matches"');
    expect(text).toContain("İstanbul Süper Ligi U18");
    expect(text).toContain("Tozkoparan Spor Salonu");
    expect(text).toContain("<v>3</v>");
  });
});
