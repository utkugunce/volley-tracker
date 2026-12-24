import { describe, expect, it } from "vitest";
import { compactMatch } from "../compactMatch";
import type { Match } from "@/types/fixture";

const base = { id: "m1", home_team: "A", away_team: "B", date: "2026-12-26" } as Match;
const noDiff = { has_diff: false, date_diff: false, vb_date: "2026-12-26", details: null };

describe("compactMatch", () => {
  it("fark yoksa discrepancy, kullanılmayan adlar ve null alanlar gider; kaynak değişmez", () => {
    const match: Match = {
      ...base,
      volleybox: { synced: true, match_id: "4", url: "u", host_name: "A", guest_name: "B", score: null, has_score: false, vb_hall: "S", discrepancy: noDiff },
    };
    const snapshot = structuredClone(match);
    expect(compactMatch(match)).toEqual({ ...base, volleybox: { synced: true, match_id: "4", url: "u", has_score: false, vb_hall: "S" } });
    expect(match).toEqual(snapshot);
    expect(compactMatch(match)).toBe(compactMatch(match));
  });

  it("gerçek farkın tüm ayrıntılarını korur", () => {
    const discrepancy = { has_diff: true, time_diff: true, hall_diff: false, vb_time: "11:00", vb_hall: null, details: "Saat Değişti" };
    expect(compactMatch({ ...base, volleybox: { synced: true, discrepancy } }).volleybox?.discrepancy).toEqual(discrepancy);
  });

  it("Volleybox bilgisi olmayan maçı aynen döndürür", () => {
    expect(compactMatch(base)).toBe(base);
  });
});
