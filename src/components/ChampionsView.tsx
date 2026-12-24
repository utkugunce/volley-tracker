"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Award, ExternalLink, Medal, Trophy, X } from "lucide-react";
import { TeamBadge } from "@/components/TeamBadge";
import {
  ChampionEntry,
  getChampionSeasons,
  getConfirmedChampions,
  PodiumTeam,
} from "@/utils/champions";

interface ChampionsViewProps {
  selectedCity?: string;
  onSelectCity?: (slug: string) => void;
}

const RANK_STYLES: Record<
  1 | 2 | 3,
  {
    row: string;
    badge: string;
    name: string;
    label: string;
  }
> = {
  1: {
    row: "border-amber-500/30 bg-amber-500/[0.07]",
    badge: "border-amber-400/40 bg-amber-500/20 text-amber-300",
    name: "text-sm font-semibold text-amber-50",
    label: "1.",
  },
  2: {
    row: "border-slate-400/20 bg-slate-400/[0.04]",
    badge: "border-slate-400/30 bg-slate-400/15 text-slate-200",
    name: "text-xs font-medium text-slate-200",
    label: "2.",
  },
  3: {
    row: "border-orange-500/20 bg-orange-500/[0.04]",
    badge: "border-orange-500/30 bg-orange-500/15 text-orange-300",
    name: "text-xs font-medium text-slate-300",
    label: "3.",
  },
};

function PodiumRow({
  item,
  season,
}: {
  item: PodiumTeam;
  season: string;
}) {
  const style = RANK_STYLES[item.rank];
  const isCurrentSeason = season === "2026/27";

  return (
    <div
      className={`flex items-center justify-between gap-2.5 rounded-xl border px-2.5 py-2 transition-colors ${style.row}`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-[11px] font-bold tabular-nums ${style.badge}`}
        >
          {item.rank === 1 ? (
            <Trophy className="h-3.5 w-3.5" />
          ) : (
            <span className="flex items-center gap-0.5">{style.label}</span>
          )}
        </span>

        <TeamBadge
          name={item.team}
          logoUrl={item.logoUrl}
          size={item.rank === 1 ? "md" : "sm"}
        />

        <div className="min-w-0">
          {isCurrentSeason ? (
            <Link
              href={`/takim/${item.teamSlug}`}
              className={`block truncate hover:underline ${style.name}`}
              title={item.team}
            >
              {item.team}
            </Link>
          ) : item.teamUrl ? (
            <a
              href={item.teamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`block truncate hover:underline ${style.name}`}
              title={item.team}
            >
              {item.team}
            </a>
          ) : (
            <span className={`block truncate ${style.name}`} title={item.team}>
              {item.team}
            </span>
          )}
        </div>
      </div>

      {item.teamUrl && (
        <a
          href={item.teamUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-md p-1 text-slate-500 transition-colors hover:bg-white/5 hover:text-slate-200"
          title="Volleybox sayfası"
          aria-label={`${item.team} Volleybox`}
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );
}

function PodiumCard({
  entry,
  onSelectCity,
}: {
  entry: ChampionEntry;
  onSelectCity?: (slug: string) => void;
}) {
  const isCurrentSeason = entry.season === "2026/27";

  return (
    <article className="flex flex-col justify-between gap-3 rounded-2xl border border-line/80 bg-surface p-3.5 shadow-sm transition-colors hover:border-amber-500/30">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectCity?.(entry.citySlug)}
              className="rounded-md bg-white/[0.06] px-2 py-0.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
            >
              {entry.city}
            </button>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                entry.ageCategory === "U18"
                  ? "bg-sky-500/15 text-sky-300"
                  : "bg-emerald-500/15 text-emerald-300"
              }`}
            >
              {entry.ageCategory}
            </span>
            <span className="rounded-md border border-line/80 bg-black/20 px-1.5 py-0.5 text-[11px] font-medium text-slate-300 tabular-nums">
              {entry.season}
            </span>
          </div>
          <p className="truncate text-xs text-slate-400" title={entry.category}>
            {entry.category}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isCurrentSeason && (
            <Link
              href={`/lig/${entry.citySlug}/${entry.leagueSlug}`}
              className="rounded-lg border border-line/80 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white"
            >
              Lig
            </Link>
          )}
          {entry.tournamentUrl && (
            <a
              href={entry.tournamentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-line/80 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white"
              title="Volleybox turnuva sayfası"
            >
              VB
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {entry.podium.map((item) => (
          <PodiumRow
            key={`${entry.id}-${item.rank}-${item.teamSlug}`}
            item={item}
            season={entry.season}
          />
        ))}
      </div>
    </article>
  );
}

export function ChampionsView({
  selectedCity,
  onSelectCity,
}: ChampionsViewProps) {
  const [ageFilter, setAgeFilter] = useState<"all" | "U18" | "U16">("all");
  const [seasonFilter, setSeasonFilter] = useState<string>("all");

  const seasons = useMemo(() => getChampionSeasons(), []);
  const allEntries = useMemo(() => getConfirmedChampions(), []);

  const filteredEntries = useMemo(
    () =>
      getConfirmedChampions({
        citySlug: selectedCity,
        ageCategory: ageFilter,
        season: seasonFilter,
      }),
    [selectedCity, ageFilter, seasonFilter]
  );

  const selectedCityName = useMemo(() => {
    if (!selectedCity || selectedCity === "all") return null;
    return allEntries.find((e) => e.citySlug === selectedCity)?.city || selectedCity;
  }, [allEntries, selectedCity]);

  const hasActiveFilter =
    ageFilter !== "all" ||
    seasonFilter !== "all" ||
    Boolean(selectedCity && selectedCity !== "all");

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/80 bg-surface p-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
            <Award className="h-4 w-4" />
          </span>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-wide text-white uppercase">
              Şampiyonlar & Podyum
            </h2>
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-xs font-semibold text-slate-300 tabular-nums">
              {filteredEntries.length}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedCityName && (
            <button
              type="button"
              onClick={() => onSelectCity?.("all")}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
            >
              {selectedCityName}
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <div className="flex items-center rounded-xl border border-line/80 bg-black/20 p-0.5">
            <button
              type="button"
              onClick={() => setSeasonFilter("all")}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                seasonFilter === "all"
                  ? "bg-white/10 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Tüm Sezonlar
            </button>
            {seasons.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSeasonFilter(s)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                  seasonFilter === s
                    ? "bg-amber-500/20 text-amber-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-xl border border-line/80 bg-black/20 p-0.5">
            {(["all", "U18", "U16"] as const).map((age) => (
              <button
                key={age}
                type="button"
                onClick={() => setAgeFilter(age)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  ageFilter === age
                    ? "bg-white/10 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {age === "all" ? "Tümü" : age}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-line/80 bg-surface py-12 text-center">
          <Medal className="h-8 w-8 text-slate-600" />
          <p className="text-sm text-slate-400">
            Seçili filtrelere uygun podyum kaydı bulunamadı.
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setAgeFilter("all");
                setSeasonFilter("all");
                onSelectCity?.("all");
              }}
              className="rounded-lg border border-line/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/5"
            >
              Filtreleri Sıfırla
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredEntries.map((entry) => (
            <PodiumCard
              key={entry.id}
              entry={entry}
              onSelectCity={onSelectCity}
            />
          ))}
        </div>
      )}
    </section>
  );
}
