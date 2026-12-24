// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Match } from "@/types/fixture";
import { buildTodoList } from "../todoList";

const TODAY = "2026-12-24";

function match(overrides: Partial<Match> = {}): Match {
  return {
    id: "m-1",
    city: "İstanbul",
    date: "2026-10-20",
    time: "14:00",
    hall: "Caferağa",
    category: "Genç Kızlar Süper Lig",
    age_group: "Genç",
    gender: "Kız",
    group: "A Grubu",
    match_no: "1",
    home_team: "VakıfBank",
    away_team: "Fenerbahçe",
    status: "upcoming",
    ...overrides,
  } as Match;
}

const finished = { status: "finished", score: "3 - 0", home_score: 3, away_score: 0 } as const;
const synced = { synced: true, url: "https://women.volleybox.net/tr/x-c1", has_score: false };

describe("buildTodoList", () => {
  it("lists a result that Volleybox lacks, linking to the Volleybox match", () => {
    const [item] = buildTodoList([match({ ...finished, volleybox: synced })], TODAY);
    expect(item).toMatchObject({ kind: "score", url: synced.url, upcoming: false });
    expect(item.copyText).toContain("3-0");
  });

  it("marks matches not yet played as upcoming", () => {
    const items = buildTodoList(
      [match({ id: "past", ...finished }), match({ id: "next", date: "2027-01-10" })],
      TODAY
    );
    expect(items.map((i) => [i.kind, i.upcoming])).toEqual(
      expect.arrayContaining([["match", false], ["match", true]])
    );
  });

  it("orders scores before missing matches before differences", () => {
    const diff = {
      ...synced,
      has_score: true,
      discrepancy: { has_diff: true, date_diff: true, time_diff: false, hall_diff: false, vb_date: "2026-10-21" },
    };
    const items = buildTodoList(
      [
        match({ id: "d", ...finished, volleybox: diff }),
        match({ id: "m", ...finished }),
        match({ id: "s", ...finished, volleybox: synced }),
      ],
      TODAY
    );
    expect(items.map((i) => i.kind)).toEqual(["score", "match", "diff"]);
    expect(items[2].detail).toContain("2026-10-21");
  });

  it("gives the same match in two cities distinct keys", () => {
    const items = buildTodoList([match(finished), match({ ...finished, city: "Ankara" })], TODAY);
    expect(new Set(items.map((i) => i.key)).size).toBe(2);
  });
});
