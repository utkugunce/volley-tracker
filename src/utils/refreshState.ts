import { readDataJson } from "./dataTimestamps";
import type { FixturesData, RefreshState } from "@/types/fixture";

export { refreshNote } from "./refreshNote";

interface RefreshFields {
  slug?: string;
  refresh_state?: RefreshState;
  last_attempt_at?: string;
  last_success_at?: string | null;
}

/**
 * data/cities.json'daki "son deneme" ve "son eksiksiz başarı" bilgisini veriye ekler.
 * Korunan (eski) veri hiçbir zaman yeni güncellenmiş gibi görünmez.
 */
export function withRefreshState(data: FixturesData, slug: string): FixturesData {
  const index = readDataJson("data/cities.json") as (RefreshFields & { cities?: RefreshFields[] }) | null;
  const all = slug === "all";
  const entry = all ? index : index?.cities?.find((city) => city.slug === slug);
  if (!entry?.refresh_state) return data;
  const lastSuccess = entry.last_success_at || undefined;
  return {
    ...data,
    refresh_state: entry.refresh_state,
    last_attempt_at: entry.last_attempt_at,
    last_success_at: lastSuccess,
    updated_at: lastSuccess && (all || entry.refresh_state !== "success") ? lastSuccess : data.updated_at,
  };
}
