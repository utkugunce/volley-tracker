// @vitest-environment node
import fs from "fs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { refreshNote, withRefreshState } from "../refreshState";
import type { FixturesData } from "@/types/fixture";

const base = { city: "İzmir", updated_at: "2026-12-26T12:00:00+03:00" } as FixturesData;
const index = {
  updated_at: "2026-12-20T10:00:00+03:00",
  last_success_at: "2026-12-20T10:00:00+03:00",
  last_attempt_at: "2026-12-26T12:00:00+03:00",
  refresh_state: "partial",
  cities: [
    { slug: "izmir", refresh_state: "partial", last_success_at: "2026-12-18T09:00:00+03:00", last_attempt_at: "2026-12-26T12:00:00+03:00" },
    { slug: "ankara", refresh_state: "success", last_success_at: "2026-12-26T12:00:00+03:00", last_attempt_at: "2026-12-26T12:00:00+03:00" },
  ],
};

function useIndex(value: unknown) {
  vi.spyOn(fs, "readFileSync").mockReturnValue(JSON.stringify(value));
}

describe("yenileme durumu", () => {
  afterEach(() => vi.restoreAllMocks());

  it("korunan il verisi son başarılı zamanını gösterir", () => {
    useIndex(index);
    expect(withRefreshState(base, "izmir")).toMatchObject({
      updated_at: "2026-12-18T09:00:00+03:00",
      last_success_at: "2026-12-18T09:00:00+03:00",
      last_attempt_at: "2026-12-26T12:00:00+03:00",
      refresh_state: "partial",
    });
  });

  it("başarılı ilin zamanına dokunmaz", () => {
    useIndex(index);
    expect(withRefreshState(base, "ankara")).toMatchObject({ updated_at: base.updated_at, refresh_state: "success" });
  });

  it("tüm iller görünümü son eksiksiz güncellemeyi gösterir", () => {
    useIndex(index);
    expect(withRefreshState(base, "all")).toMatchObject({ updated_at: index.last_success_at, refresh_state: "partial" });
  });

  it("alanları olmayan eski indeks veriyi değiştirmez", () => {
    useIndex({ updated_at: index.updated_at, cities: [{ slug: "izmir" }] });
    expect(withRefreshState(base, "all")).toEqual(base);
    expect(withRefreshState(base, "izmir")).toEqual(base);
  });

  it.each([
    ["success", null],
    [undefined, null],
    ["partial", /^Eksik güncelleme · son deneme 26\.12\.2026 12:00$/],
    ["failed", /^Güncelleme başarısız · son deneme/],
  ] as const)("uyarı metni: %s", (state, expected) => {
    const note = refreshNote({ refresh_state: state, last_attempt_at: "2026-12-26T12:00:00+03:00" });
    if (expected === null) expect(note).toBeNull();
    else expect(note).toMatch(expected);
  });
});
