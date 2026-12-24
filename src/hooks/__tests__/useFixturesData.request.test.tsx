import { afterEach, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useFixturesData } from "../useFixturesData";
import { useFavorites } from "../useFavorites";
import type { FixturesData, Match } from "@/types/fixture";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const match = (id: string) => ({ id, date: "2026-12-01", home_team: id, away_team: "B", status: "upcoming" }) as Match;

it("kısmi veriyi CDN'in paylaşabileceği sabit adresten tamamlar", async () => {
  const full = { matches: [match("a"), match("b")], total_matches: 2, updated_at: "" } as unknown as FixturesData;
  const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(full)));
  vi.stubGlobal("fetch", fetchMock);
  const initialData = { ...full, matches: [match("a")] };
  const { result } = renderHook(() =>
    useFixturesData({ initialData, initialCity: "all", initialDataPartial: true, currentCitySlug: "all" })
  );
  await waitFor(() => expect(result.current.isPartialData).toBe(false));
  expect(result.current.data.matches).toHaveLength(2);
  expect(fetchMock.mock.calls).toEqual([["/api/fixtures?city=all"]]);
});

it("bozuk favori kaydı sayfayı düşürmez ve toggle referansı sabit kalır", () => {
  localStorage.setItem("tvf_favorites", "null");
  const { result } = renderHook(() => useFavorites([]));
  const { toggleFavorite } = result.current;
  expect(result.current.favorites).toEqual([]);
  act(() => toggleFavorite("m1"));
  expect(result.current.favorites).toEqual(["m1"]);
  expect(result.current.toggleFavorite).toBe(toggleFavorite);
});
