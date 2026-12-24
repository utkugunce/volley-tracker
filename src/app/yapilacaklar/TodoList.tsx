"use client";

import { useEffect, useState } from "react";
import type { TodoItem, TodoKind } from "@/utils/todoList";

const STORAGE_KEY = "yapilacaklar:gecilen";

const SECTIONS: Array<{ kind: TodoKind; title: string }> = [
  { kind: "score", title: "Skor girilecek" },
  { kind: "match", title: "Maç eklenecek" },
  { kind: "diff", title: "Tarih, saat, salon farkı" },
];

const BUTTON = "rounded-lg border border-line px-2.5 py-1.5 text-xs font-bold hover:bg-panel";

export function TodoList({ items }: { items: TodoItem[] }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      // localStorage yalnızca istemcide var; ilk çizim sunucuyla aynı kalmalı.
      if (Array.isArray(saved)) setSkipped(saved.filter((k): k is string => typeof k === "string"));
    } catch {
      // Bozuk ya da erişilemeyen depo: geçilen yokmuş gibi davran.
    }
  }, []);

  const toggleSkip = (key: string) => {
    const next = skipped.includes(key) ? skipped.filter((k) => k !== key) : [...skipped, key];
    setSkipped(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Kaydedilemezse işaret bu oturum boyunca geçerli kalır.
    }
  };

  const copy = async (item: TodoItem) => {
    try {
      await navigator.clipboard.writeText(item.copyText);
      setCopied(item.key);
    } catch {
      setCopied("");
    }
  };

  const visible = items.filter(
    (i) => skipped.includes(i.key) === showSkipped && (showUpcoming || !i.upcoming)
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap gap-4 text-xs font-bold">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={showUpcoming} onChange={(e) => setShowUpcoming(e.target.checked)} />
          Oynanmamışlar
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={showSkipped} onChange={(e) => setShowSkipped(e.target.checked)} />
          Geçilenler
        </label>
      </div>

      {visible.length === 0 && <p className="text-sm text-ink-2">Liste boş.</p>}

      {SECTIONS.map(({ kind, title }) => {
        const rows = visible.filter((i) => i.kind === kind);
        if (rows.length === 0) return null;
        const groups = new Map<string, TodoItem[]>();
        for (const row of rows) {
          const group = `${row.city} · ${row.category}`;
          groups.set(group, [...(groups.get(group) ?? []), row]);
        }
        return (
          <section key={kind} className="mb-8">
            <h2 className="mb-2 text-base font-black">
              {title} ({rows.length})
            </h2>
            {Array.from(groups, ([group, list]) => (
              <div key={group} className="mb-4">
                <h3 className="mb-1 text-xs font-bold text-ink-2">{group}</h3>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {list.map((item) => (
                    <li key={item.key} className="flex flex-wrap items-center gap-2 p-2.5">
                      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                        <p className="text-sm font-bold">
                          {item.home} – {item.away} {item.score}
                        </p>
                        <p className="text-xs text-ink-3">
                          {[item.date, item.time, item.detail].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className={BUTTON}>
                          Volleybox
                        </a>
                      )}
                      <button type="button" onClick={() => copy(item)} className={BUTTON}>
                        {copied === item.key ? "Kopyalandı" : "Kopyala"}
                      </button>
                      <button type="button" onClick={() => toggleSkip(item.key)} className={BUTTON}>
                        {showSkipped ? "Geri al" : "Geç"}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}
