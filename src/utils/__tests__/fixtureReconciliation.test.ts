// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { FixturesData, Match } from "@/types/fixture";

const mockGetInitialFixtures = vi.fn();

vi.mock("../getInitialFixtures", () => ({
  getInitialFixtures: (...args: unknown[]) => mockGetInitialFixtures(...args),
}));

import { reconcileWithLocalFixtures } from "../fixtureReconciliation";

function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: "ankara-20261120-001",
    city: "Ankara",
    date: "2026-11-20",
    time: "18:00",
    hall: "TVF Başkent",
    category: "Genç Kızlar Süper Lig",
    age_group: "Genç",
    gender: "Kız",
    group: "1. Grup",
    match_no: "1",
    home_team: "PTT Spor U18",
    away_team: "İlbank U18",
    score: "3 - 1",
    home_score: 3,
    away_score: 1,
    set_scores: ["25-20", "25-22", "20-25", "25-18"],
    status: "finished",
    ...overrides,
  };
}

describe("reconcileWithLocalFixtures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates stale Supabase volleybox metadata when local JSON has newly synced has_score=true", () => {
    const supabaseMatch = makeMatch({
      volleybox: {
        synced: true,
        match_id: 123,
        url: "https://women.volleybox.net/tr/match-c123",
        has_score: false,
        score: null,
      },
    });
    const localMatch = makeMatch({
      volleybox: {
        synced: true,
        match_id: 123,
        url: "https://women.volleybox.net/tr/match-c123",
        has_score: true,
        score: "3 - 1",
      },
    });

    mockGetInitialFixtures.mockReturnValue({
      updated_at: "2026-11-24T13:00:00Z",
      source: "test",
      total_matches: 1,
      filters: { categories: [], age_groups: [], genders: [], halls: [] },
      matches: [localMatch],
      standings: {},
    } satisfies FixturesData);

    const result = reconcileWithLocalFixtures(
      {
        updated_at: "2026-11-24T10:00:00Z",
        source: "supabase",
        total_matches: 1,
        filters: { categories: [], age_groups: [], genders: [], halls: [] },
        matches: [supabaseMatch],
        standings: {},
      },
      "ankara"
    );

    expect(result.matches[0].volleybox?.has_score).toBe(true);
    expect(result.matches[0].volleybox?.score).toBe("3 - 1");
  });

  it("clears stale Supabase volleybox discrepancy when local JSON has resolved discrepancy", () => {
    const supabaseMatch = makeMatch({
      status: "upcoming",
      score: "- : -",
      home_score: null,
      away_score: null,
      set_scores: [],
      volleybox: {
        synced: true,
        match_id: 456,
        has_score: false,
        vb_date: "2026-11-26",
        vb_time: "19:00",
        discrepancy: { has_diff: true, date_diff: true, time_diff: true, vb_date: "2026-11-26", vb_time: "19:00" },
      },
    });
    const localMatch = makeMatch({
      status: "upcoming",
      score: "- : -",
      home_score: null,
      away_score: null,
      set_scores: [],
      volleybox: {
        synced: true,
        match_id: 456,
        has_score: false,
        vb_date: "2026-11-20",
        vb_time: "18:00",
        discrepancy: { has_diff: false },
      },
    });

    mockGetInitialFixtures.mockReturnValue({
      updated_at: "2026-11-24T14:30:00Z",
      source: "test",
      total_matches: 1,
      filters: { categories: [], age_groups: [], genders: [], halls: [] },
      matches: [localMatch],
      standings: {},
    } satisfies FixturesData);

    const result = reconcileWithLocalFixtures(
      {
        updated_at: "2026-11-24T14:00:00Z",
        source: "supabase",
        total_matches: 1,
        filters: { categories: [], age_groups: [], genders: [], halls: [] },
        matches: [supabaseMatch],
        standings: {},
      },
      "aksaray"
    );

    expect(result.matches[0].volleybox?.discrepancy?.has_diff).toBe(false);
    expect(result.matches[0].volleybox?.vb_date).toBe("2026-11-20");
  });
});
