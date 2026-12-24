// @vitest-environment node
import { describe, expect, it } from "vitest";
import mappingsJson from "../../data/volleybox-mappings.json";
import loader from "../../config/volleybox-mappings-loader.cjs";
import {
  buildVolleyboxLeagueMap,
  buildVolleyboxMap,
  getVolleyboxLeagueMapping,
  getVolleyboxMapping,
} from "@/utils/volleybox";
import type { VolleyboxMappingsFile } from "@/types/fixture";

const { DROPPED_FIELDS } = loader;
const source = mappingsJson as unknown as VolleyboxMappingsFile;

/** Yükleyicinin ürettiği modülü gerçekten çalıştırır (tarayıcıdaki yol). */
function runLoader(data: unknown): VolleyboxMappingsFile {
  const code = loader(JSON.stringify(data)).replace("export default", "return");
  return new Function(code)() as VolleyboxMappingsFile;
}

const strip = <T extends object>(item: T | undefined) =>
  item && Object.fromEntries(Object.entries(item).filter(([key]) => !DROPPED_FIELDS.includes(key)));

describe("volleybox-mappings-loader", () => {
  const client = runLoader(source);

  it("atılan alanlar dışında veriyi birebir korur", () => {
    expect(client.mappings).toEqual(source.mappings.map(strip));
    expect(client.leagues).toEqual((source.leagues || []).map(strip));
  });

  it("null, eksik alan, boş metin ve yabancı URL'leri ayırt eder", () => {
    const rows = [
      { internal_name: "A", note: null, aliases: [], volleybox_url: "https://women.volleybox.net/a-t1" },
      { internal_name: "B", note: "", volleybox_url: "https://volleybox.net/b-t2", confidence: "broken" },
      { internal_name: "C" },
    ];
    expect(runLoader({ mappings: rows })).toEqual({ mappings: rows, leagues: [] });
  });

  it("takım ve lig aramaları tam veriyle aynı kaydı bulur", () => {
    const fullMap = buildVolleyboxMap(source);
    const clientMap = buildVolleyboxMap(client);
    expect(clientMap.size).toBe(fullMap.size);
    for (const { internal_name, internal_category, city } of source.mappings) {
      expect(getVolleyboxMapping(internal_name, internal_category, clientMap, city)).toEqual(
        strip(getVolleyboxMapping(internal_name, internal_category, fullMap, city))
      );
    }
    const fullLeagues = buildVolleyboxLeagueMap(source);
    const clientLeagues = buildVolleyboxLeagueMap(client);
    for (const { internal_name, city } of source.leagues || []) {
      expect(getVolleyboxLeagueMapping(internal_name, city, clientLeagues)).toEqual(
        strip(getVolleyboxLeagueMapping(internal_name, city, fullLeagues))
      );
    }
  });
});
