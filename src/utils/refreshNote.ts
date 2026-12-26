import { formatSyncDateTime } from "./formatSyncDate";
import type { FixturesData } from "@/types/fixture";

// İstemci bileşenlerinden de kullanılır; buraya sunucuya özel (fs) içe aktarma eklemeyin.
/** Eksik ya da başarısız yenilemede gösterilecek kısa uyarı; aksi halde null. */
export function refreshNote(data?: Pick<FixturesData, "refresh_state" | "last_attempt_at"> | null): string | null {
  if (!data?.refresh_state || data.refresh_state === "success") return null;
  const label = data.refresh_state === "partial" ? "Eksik güncelleme" : "Güncelleme başarısız";
  return data.last_attempt_at ? `${label} · son deneme ${formatSyncDateTime(data.last_attempt_at).full}` : label;
}
