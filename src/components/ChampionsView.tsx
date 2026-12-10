"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Trophy, ExternalLink, ArrowRight } from "lucide-react";
import { TeamBadge } from "@/components/TeamBadge";
import { getConfirmedChampions } from "@/utils/champions";

interface ChampionsViewProps {
  selectedCity: string;
  onSelectCity: (slug: string) => void;
}

export const ChampionsView: React.FC<ChampionsViewProps> = ({
  selectedCity,
  onSelectCity,
}) => {
  const [ageFilter, setAgeFilter] = useState<"all" | "U18" | "U16">("all");

  const allChampions = useMemo(() => getConfirmedChampions(), []);
  const filteredChampions = useMemo(
    () =>
      getConfirmedChampions({
        citySlug: selectedCity,
        ageCategory: ageFilter,
      }),
    [selectedCity, ageFilter]
  );

  const isCityFiltered = Boolean(selectedCity && selectedCity !== "all" && selectedCity !== "Tüm İller");

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-surface border border-line/80 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-card">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <Trophy size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                2026/27 İl Şampiyonları
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-scoreboard font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 tabular-nums">
                {filteredChampions.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-xl bg-canvas/70 border border-line/70 p-0.5">
            {(["all", "U18", "U16"] as const).map((age) => {
              const label = age === "all" ? "Tümü" : age;
              const active = ageFilter === age;
              return (
                <button
                  key={age}
                  type="button"
                  onClick={() => setAgeFilter(age)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? "bg-primary text-primary-fg"
                      : "text-ink-2 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {isCityFiltered && (
            <button
              type="button"
              onClick={() => onSelectCity("all")}
              className="px-2.5 py-1.5 rounded-xl bg-surface-raised border border-line text-xs font-semibold text-ink-2 hover:text-white transition-colors cursor-pointer"
            >
              Tüm İller ({allChampions.length})
            </button>
          )}
        </div>
      </div>

      {filteredChampions.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line/80 p-8 text-center space-y-3">
          <Trophy size={28} className="mx-auto text-ink-3" />
          <p className="text-sm font-semibold text-ink-2">
            Bu filtre için henüz kesinleşmiş şampiyon bulunmuyor.
          </p>
          {isCityFiltered && allChampions.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectCity("all")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-fg text-xs font-bold cursor-pointer"
            >
              <span>Tüm Şampiyonları Göster ({allChampions.length})</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredChampions.map((item) => (
            <article
              key={`${item.citySlug}-${item.ageCategory}-${item.champion}`}
              className="rounded-2xl bg-surface border border-amber-500/25 hover:border-amber-400/50 transition-colors p-4 flex flex-col justify-between gap-3.5 shadow-card"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider bg-primary/15 text-primary border border-primary/30">
                      {item.city}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-surface-raised text-ink-2 border border-line/70">
                      {item.ageCategory}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                    <Trophy size={12} />
                    <span>Şampiyon</span>
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <TeamBadge
                    name={item.champion}
                    logoUrl={item.championLogoUrl || undefined}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <Link
                      href={`/takim/${item.championSlug}/${item.citySlug}`}
                      className="text-sm sm:text-base font-extrabold text-white hover:text-amber-300 transition-colors line-clamp-2 block"
                    >
                      {item.champion}
                    </Link>
                    <p className="text-xs text-ink-3 truncate mt-0.5">
                      {item.category}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-line/60 flex items-center justify-between gap-2 text-xs">
                <Link
                  href={item.leagueHref}
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <span>Lig Sayfası</span>
                  <ArrowRight size={12} />
                </Link>
                {item.tournamentUrl && (
                  <a
                    href={item.tournamentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-ink-3 hover:text-white transition-colors"
                  >
                    <span>Volleybox</span>
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
