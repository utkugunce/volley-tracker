import { describe, expect, it } from "vitest";
import { getAppRoute, parseAppRoute } from "../dashboardRoutes";

// "/" artık yapılacaklar listesi; panodaki "Anasayfa" sekmesi /all adresinde yaşar.
describe("home tab route", () => {
  it("points at /all, never at the to-do list on /", () => {
    expect(getAppRoute("home")).toBe("/all");
    expect(getAppRoute("home", "all")).toBe("/all");
    expect(getAppRoute("home", "Tüm İller")).toBe("/all");
    expect(getAppRoute("home", "ankara")).toBe("/ankara");
  });

  it("reads /all back as the home tab for every city", () => {
    expect(parseAppRoute("/all")).toEqual({ tab: "home", city: "all" });
  });
});
