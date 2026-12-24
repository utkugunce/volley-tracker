import type { Metadata } from "next";
import { loadFixtures } from "@/utils/loadFixtures";
import { getIstanbulDateString } from "@/utils/calendar";
import { formatSyncDateTime } from "@/utils/formatSyncDate";
import { buildTodoList } from "@/utils/todoList";
import { TodoList } from "./TodoList";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Yapılacaklar",
  robots: { index: false, follow: false },
};

export default async function YapilacaklarPage() {
  const data = await loadFixtures("all");
  const items = buildTodoList(data.matches, getIstanbulDateString());

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto max-w-3xl px-3 py-6">
        <h1 className="text-2xl font-black">Yapılacaklar</h1>
        <p className="text-xs text-ink-3 mb-4">Veri: {formatSyncDateTime(data.updated_at).full}</p>
        <TodoList items={items} />
      </div>
    </main>
  );
}
