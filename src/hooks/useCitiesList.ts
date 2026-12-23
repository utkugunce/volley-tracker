import { useState, useEffect } from "react";
import type { CityInfo } from "@/types/fixture";

/** /api/cities yanıtındaki il kaydı: CityInfo alanları + sayaçlar. */
export type CityListItem = CityInfo & { finished_count?: number; scored_matches?: number };

interface CitiesApiResponse {
  cities?: CityListItem[];
  updated_at?: string;
}

let cachedResponse: CitiesApiResponse | null = null;
let inflightPromise: Promise<CitiesApiResponse | null> | null = null;

function fetchCitiesOnce(): Promise<CitiesApiResponse | null> {
  if (cachedResponse) return Promise.resolve(cachedResponse);
  if (inflightPromise) return inflightPromise;
  inflightPromise = fetch("/api/cities")
    .then((res) => res.json() as Promise<CitiesApiResponse>)
    .then((json) => {
      cachedResponse = json;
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
      if (active && json?.updated_at) {
        setSyncTime(json.updated_at);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return syncTime;
}
