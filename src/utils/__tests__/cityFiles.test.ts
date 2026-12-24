// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import { readAllCityFiles, readCityFile } from "../cityFiles";
import { HIDDEN_CITY_SLUGS } from "../hiddenCities";
import { getLeagueData } from "../leagueData";

afterEach(() => vi.restoreAllMocks());

describe("cityFiles", () => {
  it("il dosyasını bir kez okur ve aynı nesneyi paylaşır", () => {
    const first = readCityFile("istanbul");
    const read = vi.spyOn(fs, "readFileSync");
    expect(readCityFile("istanbul")).toBe(first);
    expect(first?.city).toBe("İstanbul");
    expect(read).not.toHaveBeenCalled();
  });

  it("olmayan ve dizin dışına çıkan slug'larda null döner", () => {
    expect(readCityFile("hayali-sehir-99")).toBeNull();
    expect(readCityFile("../fixtures")).toBeNull();
    expect(readCityFile("")).toBeNull();
  });

  it("gizli ili döndürmez", () => {
    HIDDEN_CITY_SLUGS.add("nigde");
    try {
      expect(readCityFile("nigde")).toBeNull();
    } finally {
      HIDDEN_CITY_SLUGS.delete("nigde");
    }
  });

  it("tüm iller listesi önbellek ömründe aynı referanstır ve lig sayfası sıralaması onu bozmaz", () => {
    const all = readAllCityFiles();
    expect(all.length).toBeGreaterThan(30);
    const order = readCityFile("istanbul")?.matches?.map((m) => m.id);
    expect(getLeagueData("istanbul", "genc-kizlar-super-lig")).not.toBeNull();
    expect(readCityFile("istanbul")?.matches?.map((m) => m.id)).toEqual(order);
    expect(readAllCityFiles()).toBe(all);
  });
});
