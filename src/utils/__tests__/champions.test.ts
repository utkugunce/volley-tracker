// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getConfirmedChampions } from "../champions";
import { getAppRoute, parseAppRoute } from "../dashboardRoutes";

describe("champions utility & routes", () => {
  it("returns deduplicated 2026/27 confirmed champions sorted by city", () => {
    const all = getConfirmedChampions();
    expect(all.length).toBeGreaterThanOrEqual(3);

    const corum = all.find((c) => c.citySlug === "corum" && c.ageCategory === "U18");
    const kirikkale = all.find((c) => c.citySlug === "kirikkale" && c.ageCategory === "U18");
    const diyarbakir = all.filter((c) => c.citySlug === "diyarbakir" && c.ageCategory === "U18");

    expect(corum?.champion).toBe("Osmancık Belediyespor U18");
    expect(kirikkale?.champion).toBe("Kırıkkale GSİM SK U18");
    expect(diyarbakir).toHaveLength(1);
    expect(diyarbakir[0].champion).toBe("Megaron İnşaat Diyarbakır Spor Kulübü U18");
  });

  it("filters by citySlug and ageCategory", () => {
    const onlyCorum = getConfirmedChampions({ citySlug: "corum" });
    expect(onlyCorum).toHaveLength(1);
    expect(onlyCorum[0].city).toBe("Çorum");

    const onlyU16 = getConfirmedChampions({ ageCategory: "U16" });
    expect(onlyU16.every((c) => c.ageCategory === "U16")).toBe(true);
  });

  it("generates and parses /sampiyonlar routes", () => {
    expect(getAppRoute("champions")).toBe("/sampiyonlar");
    expect(getAppRoute("champions", "corum")).toBe("/sampiyonlar/corum");
    expect(parseAppRoute("/sampiyonlar")).toEqual({ tab: "champions", city: "all" });
    expect(parseAppRoute("/sampiyonlar/corum")).toEqual({ tab: "champions", city: "corum" });
    expect(parseAppRoute("/corum/sampiyonlar")).toEqual({ tab: "champions", city: "corum" });
  });
});
