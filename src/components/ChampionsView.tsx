"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, Medal, Trophy, X } from "lucide-react";
import { TeamBadge } from "@/components/TeamBadge";
import { ChampionsEmblem } from "@/components/champions/ChampionsEmblem";
import styles from "@/components/champions/champions.module.css";
import { useCitiesList } from "@/hooks/useCitiesList";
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

type AgeFilter = "all" | "U18" | "U16";

const EXTERNAL_LINK = { target: "_blank", rel: "noopener noreferrer" } as const;

/** Kayıtlar sezon (yeniden eskiye) ve il sırasıyla gelir; aynı sıra korunarak gruplanır. */
function groupBySeasonAndCity(entries: ChampionEntry[]) {
  const seasons: { season: string; cities: ChampionEntry[][] }[] = [];
  for (const entry of entries) {
    let group = seasons[seasons.length - 1];
    if (group?.season !== entry.season) {
      group = { season: entry.season, cities: [] };
      seasons.push(group);
    }
    const city = group.cities[group.cities.length - 1];
    if (city?.[0].citySlug === entry.citySlug) city.push(entry);
    else group.cities.push([entry]);
  }
  return seasons;
}

function TeamName({
  item,
  season,
  className,
}: {
  item: PodiumTeam;
  season: string;
  className: string;
}) {
  const classes = `min-w-0 [overflow-wrap:anywhere] ${className}`;

  if (season === "2026/27") {
    return (
      <Link href={`/takim/${item.teamSlug}`} className={`${classes} hover:underline`}>
        {item.team}
      </Link>
    );
  }
  if (item.teamUrl) {
    return (
      <a href={item.teamUrl} {...EXTERNAL_LINK} className={`${classes} hover:underline`}>
        {item.team}
      </a>
    );
  }
  return <span className={classes}>{item.team}</span>;
}

function PodiumPlace({ item, season }: { item: PodiumTeam; season: string }) {
  const first = item.rank === 1;
  const tone = first
    ? `${styles.champion} rounded-xl px-4 py-3 md:col-span-2 xl:col-span-1`
    : item.rank === 2
      ? `${styles.runner} px-1 pt-3 pb-1 xl:mt-3`
      : `${styles.third} px-1 pt-3 pb-1 xl:mt-6`;

  return (
    <li className={`flex min-w-0 items-center gap-3 ${tone}`}>
      {first ? (
        <Trophy aria-hidden className={`h-6 w-6 shrink-0 ${styles.gold}`} />
      ) : (
        <span
          aria-hidden
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold tabular-nums ${styles.medal} ${item.rank === 2 ? styles.rank2 : styles.rank3}`}
        >
          {item.rank}
        </span>
      )}
      <span className="sr-only">{first ? "Şampiyon:" : `${item.rank}. sıra:`}</span>
      <TeamBadge
        name={item.team}
        logoUrl={item.logoUrl}
        size={first ? "lg" : "sm"}
        className="print:!hidden"
      />
      <TeamName
        item={item}
        season={season}
        className={
          first
            ? "font-display text-base font-bold leading-snug text-ink xl:text-lg"
            : "text-sm leading-snug text-ink-2"
        }
      />
      {item.teamUrl && (
        <a
          href={item.teamUrl}
          {...EXTERNAL_LINK}
          className="ml-auto shrink-0 rounded-md p-1 text-ink-3 transition-colors hover:text-ink print:hidden"
          title="Volleybox sayfası"
          aria-label={`${item.team} Volleybox`}
        >
          <ExternalLink aria-hidden className="h-3.5 w-3.5" />
        </a>
      )}
    </li>
  );
}

function Competition({ entry }: { entry: ChampionEntry }) {
  const linkClass =
    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-ink-3 transition-colors hover:bg-surface-raised hover:text-ink";
  const context = `${entry.city} ${entry.ageCategory} ${entry.season}`;

  return (
    <article aria-label={`${context}, ${entry.category}`} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-ink-2">
          <span className="rounded border border-line px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-ink">
            {entry.ageCategory}
          </span>
          {entry.category}
        </h4>
        <div className="flex items-center gap-1 print:hidden">
          {entry.season === "2026/27" && (
            <Link
              href={`/lig/${entry.citySlug}/${entry.leagueSlug}`}
              className={linkClass}
              aria-label={`Lig: ${context}`}
            >
              Lig
            </Link>
          )}
          {entry.tournamentUrl && (
            <a
              href={entry.tournamentUrl}
              {...EXTERNAL_LINK}
              className={linkClass}
              aria-label={`Volleybox turnuva sayfası: ${context}`}
            >
              Volleybox
              <ExternalLink aria-hidden className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      <ol className="grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {entry.podium.map((item) => (
          <PodiumPlace key={`${item.rank}-${item.teamSlug}`} item={item} season={entry.season} />
        ))}
      </ol>
    </article>
  );
}

function FilterGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-0.5 rounded-xl border border-line bg-surface-muted p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums transition-colors ${
            value === option.value
              ? "bg-selected-fill"
              : "text-ink-3 hover:bg-surface-raised hover:text-ink"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ChampionsView({ selectedCity, onSelectCity }: ChampionsViewProps) {
  const [ageFilter, setAgeFilter] = useState<AgeFilter>("all");
  const [seasonFilter, setSeasonFilter] = useState<string>("all");
  const citiesList = useCitiesList();

  const seasons = useMemo(() => getChampionSeasons(), []);
  const allEntries = useMemo(() => getConfirmedChampions(), []);

  const filteredEntries = useMemo(
    () =>
      getConfirmedChampions({
        citySlug: selectedCity,
        ageCategory: ageFilter,
        season: seasonFilter,
      }),
    [selectedCity, ageFilter, seasonFilter],
  );
  const groups = useMemo(() => groupBySeasonAndCity(filteredEntries), [filteredEntries]);
  const cityCount = new Set(filteredEntries.map((entry) => entry.citySlug)).size;

  const citySlug = selectedCity && selectedCity !== "all" ? selectedCity : null;
  const selectedCityName = citySlug
    ? allEntries.find((e) => e.citySlug === citySlug)?.city ||
      citiesList.find((c) => c.slug === citySlug)?.name ||
      citySlug.charAt(0).toLocaleUpperCase("tr-TR") + citySlug.slice(1)
    : null;

  const hasActiveFilter = ageFilter !== "all" || seasonFilter !== "all" || citySlug !== null;

  return (
    <div className={`space-y-4 ${styles.archive}`}>
      <div className={`relative overflow-hidden rounded-2xl px-5 py-6 sm:px-8 sm:py-7 ${styles.hero}`}>
        <ChampionsEmblem
          className={`pointer-events-none absolute -bottom-2 right-6 hidden h-44 w-auto md:block xl:right-12 print:!hidden ${styles.gold}`}
        />
        <div className="relative space-y-4 md:pr-56">
          <h1 className="font-display text-3xl font-bold leading-none text-ink sm:text-5xl 2xl:text-6xl">
            {selectedCityName ? `${selectedCityName} Şampiyonları` : "İl Şampiyonları"}
          </h1>
          <div className={styles.ribbon} />
          <p role="status" className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm text-ink-2">
            <span>
              <strong className="mr-1.5 font-display text-2xl font-bold tabular-nums text-ink">
                {filteredEntries.length}
              </strong>
              şampiyonluk
            </span>
            {!citySlug && (
              <span>
                <strong className="mr-1.5 font-display text-2xl font-bold tabular-nums text-ink">
                  {cityCount}
                </strong>
                il
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-2 shadow-lg lg:sticky lg:top-[calc(var(--app-header-h,110px)+8px)] print:hidden">
        <FilterGroup
          label="Sezon"
          value={seasonFilter}
          onChange={setSeasonFilter}
          options={[{ value: "all", label: "Tüm Sezonlar" }, ...seasons.map((s) => ({ value: s, label: s }))]}
        />
        <FilterGroup<AgeFilter>
          label="Yaş kategorisi"
          value={ageFilter}
          onChange={setAgeFilter}
          options={[
            { value: "all", label: "Tümü" },
            { value: "U18", label: "U18" },
            { value: "U16", label: "U16" },
          ]}
        />
        {selectedCityName && (
          <button
            type="button"
            onClick={() => onSelectCity?.("all")}
            aria-label={`${selectedCityName} il filtresini kaldır`}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm font-semibold transition-colors hover:bg-surface-raised ${styles.gold}`}
          >
            {selectedCityName}
            <X aria-hidden className="h-4 w-4" />
          </button>
        )}
      </div>

      {filteredEntries.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line bg-surface px-4 py-16 text-center">
          <Medal aria-hidden className="h-10 w-10 text-ink-3" />
          <p className="text-sm text-ink-2">Seçili filtrelere uygun podyum kaydı bulunamadı.</p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setAgeFilter("all");
                setSeasonFilter("all");
                onSelectCity?.("all");
              }}
              className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-raised"
            >
              Filtreleri Sıfırla
            </button>
          )}
        </div>
      ) : (
        groups.map(({ season, cities }) => (
          <section key={season} aria-labelledby={`season-${season.replace("/", "-")}`} className="space-y-3 pt-3">
            <div className="flex items-center gap-4">
              <h2
                id={`season-${season.replace("/", "-")}`}
                className="font-display text-3xl font-bold tabular-nums text-ink"
              >
                {season}
              </h2>
              <div aria-hidden className="h-px flex-1 bg-line" />
            </div>

            <div className={`rounded-2xl border border-line bg-surface ${styles.sheet}`}>
              {cities.map((entries) => (
                <div
                  key={entries[0].citySlug}
                  className="grid grid-cols-1 gap-3 border-b border-line p-4 last:border-b-0 lg:p-5 2xl:grid-cols-[10rem_minmax(0,1fr)] 2xl:gap-5"
                >
                  <h3 className="min-w-0 font-display text-xl font-bold text-ink [overflow-wrap:anywhere]">
                    <button
                      type="button"
                      onClick={() => onSelectCity?.(entries[0].citySlug)}
                      className="rounded text-left underline-offset-4 hover:underline print:!inline"
                    >
                      {entries[0].city}
                    </button>
                  </h3>
                  <div className="min-w-0 space-y-5">
                    {entries.map((entry) => (
                      <Competition key={entry.id} entry={entry} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
