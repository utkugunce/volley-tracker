import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const first = {
  cities: [{ name: "Ankara", slug: "ankara", matches_count: 10 }],
  updated_at: "2026-12-23T12:00:00+03:00",
};
const updated = {
  cities: [{ name: "Ankara", slug: "ankara", matches_count: 11 }],
  updated_at: "2026-12-23T12:05:00+03:00",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  // Each test starts with a fresh module-level cache.
  vi.resetModules();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("shared cities API cache", () => {
  it.each([
    ["HTTP 500", response({ error: "temporary failure" }, 500)],
    ["malformed response", response({ cities: [{ name: "Bad" }] })],
    ["missing cities array", response({ error: "invalid payload" })],
  ])("recovers on the next mount after %s", async (_description, failure) => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(response(first));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { useCitiesList, useCitiesSyncTime } = await import("../useCitiesList");
    const useDashboardCities = () => ({
      cities: useCitiesList(),
      lastSync: useCitiesSyncTime(),
    });

    const failed = renderHook(useDashboardCities);
    await waitFor(() => expect(log).toHaveBeenCalledTimes(1));
    expect(failed.result.current).toEqual({ cities: [], lastSync: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    failed.unmount();

    const recovered = renderHook(useDashboardCities);
    await waitFor(() => expect(recovered.result.current).toEqual({
      cities: first.cities,
      lastSync: first.updated_at,
    }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight request between both public hooks and caches its metadata", async () => {
    let resolveResponse!: (value: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { useCitiesList, useCitiesSyncTime } = await import("../useCitiesList");

    const cityHook = renderHook(useCitiesList);
    const syncHook = renderHook(useCitiesSyncTime);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/cities");
    await act(async () => {
      resolveResponse(response(first));
    });
    await waitFor(() => {
      expect(cityHook.result.current).toEqual(first.cities);
      expect(syncHook.result.current).toBe(first.updated_at);
    });

    cityHook.unmount();
    syncHook.unmount();
    const remounted = renderHook(() => [useCitiesList(), useCitiesSyncTime()]);
    expect(remounted.result.current).toEqual([first.cities, first.updated_at]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes expired entries on mount without discarding the last valid data on failure", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(first))
      .mockResolvedValueOnce(response({ error: "temporary failure" }, 500))
      .mockResolvedValueOnce(response(updated));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { useCitiesList, useCitiesSyncTime } = await import("../useCitiesList");
    const useDashboardCities = () => [useCitiesList(), useCitiesSyncTime()];

    const initial = renderHook(useDashboardCities);
    await waitFor(() => expect(initial.result.current).toEqual([first.cities, first.updated_at]));
    initial.unmount();

    clock.mockReturnValue(1_299_999);
    const fresh = renderHook(useDashboardCities);
    expect(fresh.result.current).toEqual([first.cities, first.updated_at]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fresh.unmount();

    clock.mockReturnValue(1_300_000);
    const failedRefresh = renderHook(useDashboardCities);
    await waitFor(() => expect(log).toHaveBeenCalledTimes(1));
    expect(failedRefresh.result.current).toEqual([first.cities, first.updated_at]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    failedRefresh.unmount();

    const recovered = renderHook(useDashboardCities);
    await waitFor(() => expect(recovered.result.current).toEqual([updated.cities, updated.updated_at]));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
