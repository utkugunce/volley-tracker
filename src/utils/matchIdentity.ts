import type { Match } from "@/types/fixture";

/** Kaynaklar arasında kimlik değişse de aynı karşılaşmayı bulan anahtar (tarih + takımlar). */
export function matchIdentityKey(m: Match): string {
  return `${m.date || ""}|${(m.home_team || "").trim()}|${(m.away_team || "").trim()}`;
}

export function isSameFixtureMatch(a: Match, b: Match): boolean {
  return matchIdentityKey(a) === matchIdentityKey(b);
}

/** Bitmiş ya da iki tarafın da sayısal skoru girilmiş maç. */
export function hasFinalScore(m: Match): boolean {
  return m.status === "finished" || ((m.home_score ?? null) !== null && (m.away_score ?? null) !== null);
}
