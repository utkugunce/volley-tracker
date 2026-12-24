import fs from "fs";
import path from "path";
import type { Match, StandingItem } from "@/types/fixture";
import { isCityHidden } from "./hiddenCities";

/** data/cities/<il>.json dosyasının uygulamada okunan alanları. */
export interface CityFile {
  city?: string;
  slug?: string;
  source?: string;
  updated_at?: string;
  filters?: { categories?: string[] };
  matches?: Match[];
  standings?: Record<string, StandingItem[]>;
}

export interface CityFileEntry {
  slug: string;
  data: CityFile;
}

/**
 * data/*.json derleme paketinden okunur ve yalnızca yeni deploy ile değişir; üretimde instance ömrü
 * boyunca önbellekte tutmak aynı JSON'un her istekte yeniden ayrıştırılmasını önler.
 */
export const CITY_DATA_TTL_MS = process.env.NODE_ENV === "production" ? Number.POSITIVE_INFINITY : 60 * 1000;

const files = new Map<string, { data: CityFile | null; at: number }>();
let allFiles: { entries: CityFileEntry[]; at: number } | null = null;

const citiesDir = () => path.join(process.cwd(), "data", "cities");

/**
 * Tek bir ilin dosyası; yoksa, bozuksa veya il gizliyse null.
 * Dönen nesne istekler arasında paylaşılır: çağıran DEĞİŞTİRMEMELİDİR.
 */
export function readCityFile(slug: string): CityFile | null {
  if (!/^[a-z0-9_-]+$/.test(slug) || isCityHidden(slug)) return null;
  const now = Date.now();
  const hit = files.get(slug);
  if (hit && now - hit.at < CITY_DATA_TTL_MS) return hit.data;

  const filePath = path.join(citiesDir(), `${slug}.json`);
  // Olmayan slug'lar önbelleğe yazılmaz: rastgele adresler belleği büyütemesin.
  if (!fs.existsSync(filePath)) return null;
  let data: CityFile | null = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    if (parsed && typeof parsed === "object") data = parsed;
  } catch (e) {
    console.warn(`Error reading city file ${slug}.json:`, e);
  }
  files.set(slug, { data, at: now });
  return data;
}

/** Yayındaki tüm illerin dosyaları (gizli iller hariç). Dizi önbellek ömrü boyunca aynı referanstır. */
export function readAllCityFiles(): CityFileEntry[] {
  const now = Date.now();
  if (allFiles && now - allFiles.at < CITY_DATA_TTL_MS) return allFiles.entries;

  const entries: CityFileEntry[] = [];
  if (fs.existsSync(citiesDir())) {
    for (const file of fs.readdirSync(citiesDir())) {
      if (!file.endsWith(".json")) continue;
      const slug = file.slice(0, -".json".length);
      const data = readCityFile(slug);
      if (data && !isCityHidden(data.city || slug) && !isCityHidden(data.slug)) entries.push({ slug, data });
    }
  }
  allFiles = { entries, at: now };
  return entries;
}
