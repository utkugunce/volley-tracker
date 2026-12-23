import { useState, useEffect } from "react";
import type { CityInfo } from "@/types/fixture";

/** /api/cities yanıtındaki il kaydı: CityInfo alanları + sayaçlar. */
export type CityListItem = CityInfo & { finished_count?: number; scored_matches?: number };

interface CitiesApiResponse {
  cities: CityListItem[];
  updated_at?: string;
}

// Match the /api/cities shared-cache freshness window.
const CITIES_CACHE_TTL_MS = 300_000;
let cachedResponse: CitiesApiResponse | null = null;
let cachedAt = 0;
let inflightPromise: Promise<CitiesApiResponse | null> | null = null;

function isCitiesApiResponse(value: unknown): value is CitiesApiResponse {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return Array.isArray(data.cities) &&
    data.cities.every((city: unknown) => {
      if (!city || typeof city !== "object") return false;
      const item = city as Record<string, unknown>;
      return typeof item.name === "string" &&
        typeof item.slug === "string" &&
        typeof item.matches_count === "number" &&
        Number.isFinite(item.matches_count);
    }) &&
    (data.updated_at === undefined || typeof data.updated_at === "string");
}

function fetchCitiesOnce(): Promise<CitiesApiResponse | null> {
  if (cachedResponse && Date.now() - cachedAt < CITIES_CACHE_TTL_MS) {
    return Promise.resolve(cachedResponse);
  }
  if (inflightPromise) return inflightPromise;
  inflightPromise = fetch("/api/cities")
    .then(async (res) => {
      if (!res.ok) throw new Error(`Cities API HTTP ${res.status}`);
      const json: unknown = await res.json();
      if (!isCitiesApiResponse(json)) throw new Error("Invalid cities API response");
      return json;
    })
    .then((json) => {
      cachedResponse = json;
      cachedAt = Date.now();
      return json;
    })
    .catch((e) => {
      console.error("Cities load error:", e);
      return null;
    })
    .finally(() => {
      inflightPromise = null;
    });
  return inflightPromise;
}

/** 81 İl listesini /api/cities'ten yükler (tek paylaşılan istek). */
export function useCitiesList() {
  const [citiesList, setCitiesList] = useState<CityListItem[]>(cachedResponse?.cities || []);

  useEffect(() => {
    let active = true;
    fetchCitiesOnce().then((json) => {
      if (active && json?.cities) {
        setCitiesList(json.cities);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return citiesList;
}

/** En son 81 il tarama zaman damgasını /api/cities üzerinden alır (tek paylaşılan istek). */
export function useCitiesSyncTime(): string | null {
  const [syncTime, setSyncTime] = useState<string | null>(cachedResponse?.updated_at || null);

  useEffect(() => {
    let active = true;
    fetchCitiesOnce().then((json) => {
      if (active && json) {
        setSyncTime(json.updated_at ?? null);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return syncTime;
}
