"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { VolleyboxWorkbenchPanel } from "@/components/dashboard/VolleyboxWorkbenchPanel";
import { useFixturesData } from "@/hooks/useFixturesData";
import { formatSyncDateTime } from "@/utils/formatSyncDate";
import { refreshNote } from "@/utils/refreshNote";
import type { FixturesData } from "@/types/fixture";

/** Ana sayfa: yalnızca Volleybox iş kuyruğu. Sunucudan kısmi veri gelir, tamamı ardından yüklenir. */
export function WorkbenchHome({ initialData }: { initialData: FixturesData }) {
  const router = useRouter();
  const { data, isPartialData, ensureFullData } = useFixturesData({
    initialData,
    initialCity: "all",
    initialDataPartial: true,
    currentCitySlug: "all",
  });

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto max-w-6xl px-3 py-4 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-xs text-ink-3">
            Veri: {formatSyncDateTime(data.updated_at).full}
            {refreshNote(data) && <span role="status" className="ml-2 font-bold text-amber-400">{refreshNote(data)}</span>}
          </p>
          <Link prefetch={false} href="/all" className="text-xs font-bold text-ink-2 hover:text-ink">
            Fikstür ve puan durumu
          </Link>
        </div>
        {/* Sayılar ancak tüm maçlar gelince doğru olur; kısmi veriyle panel gösterilmez. */}
        {isPartialData ? (
          <div role="status" className="rounded-2xl border border-line p-6 text-sm text-ink-2">
            Maçlar yükleniyor…{" "}
            <button type="button" onClick={() => void ensureFullData()} className="font-bold underline">
              Tekrar dene
            </button>
          </div>
        ) : (
          <VolleyboxWorkbenchPanel
            matches={data.matches}
            standings={data.standings}
            city={data.city}
            onSelectCity={(slug) => router.push(`/${slug}`)}
          />
        )}
      </div>
    </main>
  );
}
