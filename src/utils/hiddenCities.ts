import { slugify } from "./slugify";

/**
 * Canlıda geçici olarak gizlenen iller.
 * Tüm 81 il taramaya dahildir; resmi olmayan ligler (kurumlar, kamu, okul sporları,
 * büyük kadınlar, midi, küçük vb.) tarayıcı seviyesinde anahtar kelimeyle filtrelenir.
 */
export const HIDDEN_CITY_SLUGS = new Set<string>(["nigde", "usak", "kirikkale"]);

/**
 * Bir ilin veya il slug'ının sitede gizli olup olmadığını kontrol eder.
 */
export function isCityHidden(cityOrSlug?: string): boolean {
  if (!cityOrSlug) return false;
  const clean = slugify(cityOrSlug).toLowerCase();
  return HIDDEN_CITY_SLUGS.has(clean);
}
