import Link from "next/link";
import { TodoList } from "@/components/todo/TodoList";
import { getIstanbulDateString } from "@/utils/calendar";
import { formatSyncDateTime } from "@/utils/formatSyncDate";
import { loadFixtures } from "@/utils/loadFixtures";
import { buildTodoList } from "@/utils/todoList";

export const revalidate = 900;

export function generateMetadata(): import("next").Metadata {
  const title = "Altyapı Voleybol — TVF Fikstür ve Puan Durumu";
  const description = "Türkiye Voleybol Federasyonu 81 İl Temsilciliği Genç ve Yıldız Kızlar Süper Lig haftalık maç bülteni, puan durumu ve fikstür.";

  return {
    title: {
      absolute: title,
    },
    description,
    alternates: {
      canonical: "https://altyapivoleybol.com.tr",
    },
    openGraph: {
      title,
      description,
      type: "website",
      locale: "tr_TR",
      images: [{ url: "/opengraph-image", width: 1200, height: 630, type: "image/png", alt: "Altyapı Voleybol" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/opengraph-image"],
    },
  };
}

export default async function Page() {
  const data = await loadFixtures("all");
  const items = buildTodoList(data.matches, getIstanbulDateString());

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto max-w-3xl px-3 py-6">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-2xl font-black">Yapılacaklar</h1>
          <Link prefetch={false} href="/all" className="text-xs font-bold text-ink-2 hover:text-ink">
            Fikstür ve puan durumu
          </Link>
        </div>
        <p className="text-xs text-ink-3 mb-4">Veri: {formatSyncDateTime(data.updated_at).full}</p>
        <TodoList items={items} />
      </div>
    </main>
  );
}
