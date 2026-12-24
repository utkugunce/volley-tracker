import type { Match, VolleyboxMatchInfo } from "@/types/fixture";

const compacted = new WeakMap<Match, Match>();

/**
 * Sayfaya / API yanıtına giden maçtan, arayüzün hiç okumadığı Volleybox alanlarını çıkarır.
 * Volleybox meta verisi maç yükünün yarısından fazlasıydı; en büyük parçası, fark OLMAYAN
 * maçlarda bile tarih/saat/salonu tekrarlayan `discrepancy` nesnesiydi. Fark varsa aynen korunur.
 * Kaynak nesne değiştirilmez; sonuç aynı maç nesnesi için bir kez hesaplanır.
 */
export function compactMatch(match: Match): Match {
  if (!match.volleybox) return match;
  const hit = compacted.get(match);
  if (hit) return hit;

  const volleybox = Object.fromEntries(
    Object.entries(match.volleybox).filter(([key, value]) => {
      if (value === null || value === undefined) return false;
      if (key === "host_name" || key === "guest_name") return false;
      return key !== "discrepancy" || Boolean(match.volleybox?.discrepancy?.has_diff);
    })
  ) as unknown as VolleyboxMatchInfo;

  const result = { ...match, volleybox };
  compacted.set(match, result);
  return result;
}
