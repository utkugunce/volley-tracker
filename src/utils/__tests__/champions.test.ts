import { describe, expect, it } from "vitest";
import { getChampionSeasons, getConfirmedChampions } from "../champions";

describe("champions", () => {
  it("returns confirmed champions and podiums across seasons", () => {
    const all = getConfirmedChampions();
    expect(all.length).toBeGreaterThanOrEqual(3);

    const corum = all.find(
      (c) => c.citySlug === "corum" && c.season === "2026/27"
    );
    expect(corum).toBeDefined();
    expect(corum?.champion).toBe("Osmancık Belediyespor U18");
    expect(corum?.podium.length).toBe(3);
    expect(corum?.podium.map((p) => p.rank)).toEqual([1, 2, 3]);
  });

  it("does not include ongoing 2026/27 leagues without confirmed results", () => {
    const current = getConfirmedChampions({ season: "2026/27" });
    const istanbulCurrent = current.find((c) => c.citySlug === "istanbul");
    expect(istanbulCurrent).toBeUndefined();
  });

  it("returns available seasons sorted descending", () => {
    const seasons = getChampionSeasons();
    expect(seasons).toContain("2026/27");
    expect(seasons).toContain("2025/26");
    expect(seasons[0]).toBe("2026/27");
  });

  it("filters by citySlug, ageCategory, and season", () => {
    const onlyCorum = getConfirmedChampions({ citySlug: "corum" });
    expect(onlyCorum.every((c) => c.citySlug === "corum")).toBe(true);

    const onlyU16 = getConfirmedChampions({ ageCategory: "U16" });
    expect(onlyU16.length).toBeGreaterThan(0);
    expect(onlyU16.every((c) => c.ageCategory === "U16")).toBe(true);

    const onlyPast = getConfirmedChampions({ season: "2025/26" });
    expect(onlyPast.length).toBeGreaterThan(0);
    expect(onlyPast.every((c) => c.season === "2025/26")).toBe(true);
  });
});
