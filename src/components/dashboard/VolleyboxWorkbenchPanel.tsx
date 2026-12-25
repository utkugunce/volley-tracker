"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  Clock,
  Database,
  Download,
  ExternalLink,
  ListChecks,
  Search,
  ShieldAlert,
  Trophy,
  Users,
  X,
} from "lucide-react";
import type { Match, StandingItem } from "@/types/fixture";
import { ViewControlDropdown } from "@/components/ViewControlDropdown";
import { CityGroupBanner } from "@/components/dashboard/CityGroupBanner";
import { CollapseControlBar } from "@/components/dashboard/CollapseControlBar";
import { useCollapseControls } from "@/hooks/useCollapseControls";
import { sortCategoryList } from "@/utils/grouping";
import { getVolleyboxLeagueMapping } from "@/utils/volleybox";
import {
  buildVolleyboxExcelRows,
  buildVolleyboxWorkbenchData,
  formatMatchForVolleyboxCopy,
  formatSetScoresForVolleybox,
  getMatchAgeGroupLabel,
  getResolvedVolleyboxHallName,
  getResolvedVolleyboxTeamName,
  getVolleyboxTournamentMatchesUrl,
  VOLLEYBOX_EXCEL_HEADERS,
  VOLLEYBOX_EXCEL_MAX_ROWS,
  type VolleyboxQueueTab,
} from "@/utils/volleyboxWorkbench";
import { buildXlsxBytes, triggerXlsxDownload } from "@/utils/xlsxWriter";

interface VolleyboxWorkbenchPanelProps {
  matches: Match[];
  standings?: Record<string, StandingItem[]>;
  city?: string;
  isPartialData?: boolean;
  onEnsureFullData?: () => void;
  onSelectMatch?: (match: Match) => void;
  onSelectCity?: (slug: string) => void;
}

const DEFAULT_PAGE_SIZE = 15;

export const VolleyboxWorkbenchPanel: React.FC<VolleyboxWorkbenchPanelProps> = ({
  matches,
  standings,
  city,
  isPartialData = false,
  onEnsureFullData,
  onSelectMatch,
  onSelectCity,
}) => {
  const workbench = useMemo(
    () => buildVolleyboxWorkbenchData(matches, standings, city),
    [matches, standings, city]
  );

  // Pick a meaningful default active tab with actionable items if missing_scores is empty
  const [activeTab, setActiveTab] = useState<VolleyboxQueueTab>(() => {
    if (workbench.counts.missingScores > 0) return "missing_scores";
    if (workbench.counts.discrepancies > 0) return "discrepancies";
    if (workbench.counts.timeAnnounced > 0) return "time_announced";
    if (workbench.counts.unsynced > 0) return "unsynced";
    if (workbench.counts.unmappedTeams > 0) return "unmapped_teams";
    return "missing_scores";
  });

  const [cityFilter, setCityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [ageGroupFilter, setAgeGroupFilter] = useState<"all" | "Genç" | "Yıldız">("all");
  const [hallFilter, setHallFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [visibleLimit, setVisibleLimit] = useState<number>(DEFAULT_PAGE_SIZE);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isMatchTab =
    activeTab === "missing_scores" ||
    activeTab === "discrepancies" ||
    activeTab === "time_announced" ||
    activeTab === "unsynced";

  const resetMatchFilters = () => {
    setCityFilter("all");
    setCategoryFilter("all");
    setAgeGroupFilter("all");
    setHallFilter("all");
    setSearchQuery("");
    setVisibleLimit(DEFAULT_PAGE_SIZE);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = (key: string, text: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!text) return;
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
    setCopiedKey(key);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleTabChange = (tab: VolleyboxQueueTab) => {
    setActiveTab(tab);
    resetMatchFilters();
    if (isPartialData) {
      onEnsureFullData?.();
    }
  };

  const tabs: Array<{
    id: VolleyboxQueueTab;
    label: string;
    count: number;
    icon: React.ReactNode;
    accentClass: string;
  }> = [
    {
      id: "missing_scores",
      label: "Skoru Girilecekler",
      count: workbench.counts.missingScores,
      icon: <CheckCircle2 size={13} className="text-rose-400" />,
      accentClass: "border-rose-500/40 text-rose-300 bg-rose-500/15",
    },
    {
      id: "discrepancies",
      label: "Bilgisi Değişenler",
      count: workbench.counts.discrepancies,
      icon: <AlertTriangle size={13} className="text-amber-400" />,
      accentClass: "border-amber-500/40 text-amber-300 bg-amber-500/15",
    },
    {
      id: "time_announced",
      label: "Saati Belli Olanlar",
      count: workbench.counts.timeAnnounced,
      icon: <Clock size={13} className="text-teal-400" />,
      accentClass: "border-teal-500/40 text-teal-300 bg-teal-500/15",
    },
    {
      id: "unsynced",
      label: "VB'ye Girilmeyenler",
      count: workbench.counts.unsynced,
      icon: <ListChecks size={13} className="text-sky-400" />,
      accentClass: "border-sky-500/40 text-sky-300 bg-sky-500/15",
    },
    {
      id: "unmapped_teams",
      label: "Eşleşmeyen Takımlar",
      count: workbench.counts.unmappedTeams,
      icon: <Users size={13} className="text-purple-400" />,
      accentClass: "border-purple-500/40 text-purple-300 bg-purple-500/15",
    },
    {
      id: "standings_anomalies",
      label: "Puan & Hükmen",
      count: workbench.counts.standingsAnomalies,
      icon: <ShieldAlert size={13} className="text-amber-400" />,
      accentClass: "border-amber-500/40 text-amber-300 bg-amber-500/15",
    },
  ];

  // Collect available city options for the currently active tab
  const availableCitiesForTab = useMemo(() => {
    const set = new Set<string>();
    const addCity = (c?: string) => {
      const val = (c || "").trim();
      if (val && val !== "Tüm İller") set.add(val);
    };
    if (activeTab === "missing_scores") {
      workbench.missingScores.forEach((m) => addCity(m.city || city));
    } else if (activeTab === "discrepancies") {
      workbench.discrepancies.forEach((m) => addCity(m.city || city));
    } else if (activeTab === "time_announced") {
      workbench.timeAnnounced.forEach((m) => addCity(m.city || city));
    } else if (activeTab === "unsynced") {
      workbench.unsynced.forEach((m) => addCity(m.city || city));
    } else if (activeTab === "unmapped_teams") {
      workbench.unmappedTeams.forEach((u) => addCity(u.city));
    } else if (activeTab === "standings_anomalies") {
      workbench.standingsAnomalies.forEach((a) => addCity(a.city));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "tr"));
  }, [activeTab, workbench, city]);

  const renderCopyButton = (key: string, value: string, label: string) => {
    const isCopied = copiedKey === key;
    return (
      <button
        type="button"
        onClick={(e) => handleCopy(key, value, e)}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
          isCopied
            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
            : "bg-surface-raised hover:bg-surface-muted text-ink border-line hover:border-primary/40"
        }`}
        title={`${label} panoya kopyala`}
      >
        {isCopied ? <Check size={11} className="text-emerald-400" /> : <ClipboardCopy size={11} />}
        <span>{isCopied ? "Kopyalandı ✓" : label}</span>
      </button>
    );
  };

  const baseMatchItems = useMemo(() => {
    if (activeTab === "missing_scores") return workbench.missingScores;
    if (activeTab === "discrepancies") return workbench.discrepancies;
    if (activeTab === "time_announced") return workbench.timeAnnounced;
    if (activeTab === "unsynced") return workbench.unsynced;
    return [] as Match[];
  }, [activeTab, workbench]);

  const { availableCategories, availableHalls } = useMemo(() => {
    if (!isMatchTab) return { availableCategories: [] as string[], availableHalls: [] as string[] };
    const catSet = new Set<string>();
    const hallSet = new Set<string>();
    for (const m of baseMatchItems) {
      const effCity = m.city || city || "";
      if (cityFilter !== "all" && (effCity || "Genel") !== cityFilter) continue;
      if (m.category) catSet.add(m.category);
      const vbHall = getResolvedVolleyboxHallName(m.hall, effCity, matches, m.volleybox?.vb_hall) || m.hall;
      if (vbHall && vbHall !== "TBD") hallSet.add(vbHall);
    }
    return {
      availableCategories: sortCategoryList(Array.from(catSet)),
      availableHalls: Array.from(hallSet).sort((a, b) => a.localeCompare(b, "tr")),
    };
  }, [isMatchTab, baseMatchItems, cityFilter, city, matches]);

  const activeItems = useMemo(() => {
    const byCity = <T,>(items: T[], getCity: (item: T) => string | undefined): T[] => {
      if (cityFilter === "all") return items;
      return items.filter((item) => (getCity(item) || city) === cityFilter);
    };
    if (isMatchTab) {
      const q = searchQuery.trim().toLocaleLowerCase("tr-TR");
      return baseMatchItems.filter((m) => {
        const effCity = m.city || city || "";
        if (cityFilter !== "all" && (effCity || "Genel") !== cityFilter) return false;
        if (ageGroupFilter !== "all" && getMatchAgeGroupLabel(m) !== ageGroupFilter) return false;
        if (categoryFilter !== "all" && (m.category || "") !== categoryFilter) return false;
        if (hallFilter !== "all") {
          const vbHall =
            getResolvedVolleyboxHallName(m.hall, effCity, matches, m.volleybox?.vb_hall) || m.hall;
          if (vbHall !== hallFilter) return false;
        }
        if (q) {
          const vbHome = getResolvedVolleyboxTeamName(m.home_team, m.category, effCity);
          const vbAway = getResolvedVolleyboxTeamName(m.away_team, m.category, effCity);
          const vbHall =
            getResolvedVolleyboxHallName(m.hall, effCity, matches, m.volleybox?.vb_hall) || m.hall;
          const haystack = [
            m.home_team,
            m.away_team,
            vbHome,
            vbAway,
            m.hall,
            vbHall,
            m.group,
            m.category,
            effCity,
          ]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase("tr-TR");
          if (!haystack.includes(q)) return false;
        }
        return true;
      });
    }
    if (activeTab === "unmapped_teams") return byCity(workbench.unmappedTeams, (u) => u.city);
    return byCity(workbench.standingsAnomalies, (a) => a.city);
  }, [
    activeTab,
    isMatchTab,
    baseMatchItems,
    workbench,
    cityFilter,
    city,
    ageGroupFilter,
    categoryFilter,
    hallFilter,
    searchQuery,
    matches,
  ]);

  const isMatchFiltered =
    cityFilter !== "all" ||
    categoryFilter !== "all" ||
    ageGroupFilter !== "all" ||
    hallFilter !== "all" ||
    searchQuery.trim().length > 0;

  const visibleCount = Math.min(activeItems.length, visibleLimit);
  const hasMore = activeItems.length > visibleLimit;

  const visibleMatchGroups = useMemo(() => {
    if (!isMatchTab) {
      return {
        groups: [] as Array<{
          cityName: string;
          items: Match[];
          ageGroups: Array<{ key: string; ageLabel: string; items: Match[] }>;
        }>,
        cityNames: [] as string[],
        ageSectionKeys: [] as string[],
      };
    }
    const visibleMatches = activeItems.slice(0, visibleCount) as Match[];
    const groups: Array<{
      cityName: string;
      items: Match[];
      ageGroups: Array<{ key: string; ageLabel: string; items: Match[] }>;
    }> = [];
    for (const m of visibleMatches) {
      const cityName = (m.city || city || "Genel").trim() || "Genel";
      const last = groups[groups.length - 1];
      if (last && last.cityName === cityName) {
        last.items.push(m);
      } else {
        groups.push({ cityName, items: [m], ageGroups: [] });
      }
    }
    const ageSectionKeys: string[] = [];
    for (const g of groups) {
      for (const m of g.items) {
        const ageLabel = getMatchAgeGroupLabel(m);
        const lastAge = g.ageGroups[g.ageGroups.length - 1];
        if (lastAge && lastAge.ageLabel === ageLabel) {
          lastAge.items.push(m);
        } else {
          const key = `${g.cityName}::${ageLabel}`;
          g.ageGroups.push({ key, ageLabel, items: [m] });
          ageSectionKeys.push(key);
        }
      }
    }
    return {
      groups,
      cityNames: groups.map((g) => g.cityName),
      ageSectionKeys,
    };
  }, [isMatchTab, activeItems, visibleCount, city]);

  const cityCollapse = useCollapseControls(visibleMatchGroups.cityNames, false);
  const ageCollapse = useCollapseControls(visibleMatchGroups.ageSectionKeys, false);

  const renderCityGroupedMatches = (
    renderCard: (m: Match) => React.ReactNode
  ) =>
    visibleMatchGroups.groups.map((g) => {
      const isCityCollapsed = Boolean(cityCollapse.collapsed[g.cityName]);
      return (
        <div key={g.cityName} className="space-y-2.5 pb-2">
          <CityGroupBanner
            cityName={g.cityName}
            totalMatches={g.items.length}
            isCollapsed={isCityCollapsed}
            onToggle={() => cityCollapse.toggle(g.cityName)}
            noun="maçlarını"
            isAllCities={Boolean(onSelectCity) && (!city || city === "Tüm İller")}
            onSelectCity={onSelectCity ?? (() => {})}
          />
          {!isCityCollapsed && (
            <div className="space-y-2.5 pl-0 sm:pl-1">
              {g.ageGroups.map((ag) => {
                const isAgeCollapsed = Boolean(ageCollapse.collapsed[ag.key]);
                const ageTitle =
                  ag.ageLabel === "Genç"
                    ? "Genç Kızlar (U18)"
                    : ag.ageLabel === "Yıldız"
                      ? "Yıldız Kızlar (U16)"
                      : "Diğer";
                return (
                  <div
                    key={ag.key}
                    className="rounded-xl border border-line bg-surface-muted overflow-hidden shadow-sm"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={!isAgeCollapsed}
                      onClick={() => ageCollapse.toggle(ag.key)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          ageCollapse.toggle(ag.key);
                        }
                      }}
                      className="flex items-center justify-between px-3 py-2 bg-surface-raised/80 border-b border-line/70 cursor-pointer hover:bg-surface-raised transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Trophy size={13} className="text-amber-400 shrink-0" />
                        <span className="text-xs font-bold text-white truncate">{ageTitle}</span>
                        <span className="text-[10px] font-scoreboard tabular-nums font-bold px-1.5 py-0.5 rounded-full bg-surface border border-line text-ink-2">
                          {ag.items.length} maç
                        </span>
                      </div>
                      <ChevronDown
                        size={14}
                        className={`text-ink-2 transition-transform shrink-0 ${
                          isAgeCollapsed ? "-rotate-90" : ""
                        }`}
                      />
                    </div>
                    {!isAgeCollapsed && (
                      <div className="divide-y divide-line/60">{ag.items.map(renderCard)}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    });

  const unsyncedExportMatches = useMemo(() => {
    if (activeTab === "unsynced") {
      return activeItems as Match[];
    }
    return workbench.unsynced;
  }, [activeTab, activeItems, workbench.unsynced]);

  const excelExport = useMemo(() => {
    if (unsyncedExportMatches.length === 0) return { rows: [], skippedCount: 0 };
    return buildVolleyboxExcelRows(unsyncedExportMatches, matches, city);
  }, [unsyncedExportMatches, matches, city]);

  const handleExportExcel = () => {
    const { rows } = excelExport;
    if (rows.length === 0) return;

    const today = new Date().toISOString().slice(0, 10);
    const cityTag =
      activeTab === "unsynced" && cityFilter !== "all"
        ? `_${cityFilter.toLowerCase().replace(/[^a-z0-9]/g, "")}`
        : "";
    const totalParts = Math.ceil(rows.length / VOLLEYBOX_EXCEL_MAX_ROWS);

    for (let i = 0; i < totalParts; i++) {
      const slice = rows.slice(i * VOLLEYBOX_EXCEL_MAX_ROWS, (i + 1) * VOLLEYBOX_EXCEL_MAX_ROWS);
      const bytes = buildXlsxBytes("Matches", VOLLEYBOX_EXCEL_HEADERS, slice);
      const filename =
        totalParts === 1
          ? `volleybox_import${cityTag}_${today}.xlsx`
          : `volleybox_import${cityTag}_${today}_part${i + 1}.xlsx`;
      triggerXlsxDownload(filename, bytes);
    }

    setCopiedKey("excel-export");
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <section
      aria-label="Volleybox Operatör İş Kuyruğu"
      className="rounded-2xl bg-surface border border-line/80 shadow-card overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-3.5 sm:px-4 py-3 bg-surface-raised/60 border-b border-line/70 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
              Volleybox Operatör İş Kuyruğu
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-scoreboard tabular-nums font-bold bg-primary/15 text-primary border border-primary/30">
              %{workbench.counts.syncPercent} VB Senkron ({workbench.counts.syncedMatches}/
              {workbench.counts.totalValidMatches})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {excelExport.rows.length > 0 && (
            <button
              type="button"
              onClick={handleExportExcel}
              title={
                excelExport.skippedCount > 0
                  ? `${excelExport.skippedCount} maç turnuva veya takım eşleşmesi eksik olduğu için Excel dışında bırakılacak (en fazla 200 maç/dosya)`
                  : "Volleybox Excel toplu maç yükleme şablonu (.xlsx) olarak indir (en fazla 200 maç/dosya)"
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-[11px] font-bold transition-colors cursor-pointer"
            >
              {copiedKey === "excel-export" ? <Check size={12} /> : <Download size={12} />}
              <span>
                {copiedKey === "excel-export"
                  ? "Excel İndirildi"
                  : excelExport.skippedCount > 0
                    ? `Excel (.xlsx) İndir (${excelExport.rows.length} · ${excelExport.skippedCount} atlandı)`
                    : `Excel (.xlsx) İndir (${excelExport.rows.length})`}
              </span>
            </button>
          )}
          {isPartialData && onEnsureFullData && (
            <button
              type="button"
              onClick={onEnsureFullData}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary text-primary-fg hover:bg-primary-hover text-[11px] font-bold transition-colors cursor-pointer"
            >
              <Database size={12} className="animate-pulse" />
              <span>81 İl Tam Verisi Yükleniyor...</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Queue Tabs */}
      <div className="px-3.5 sm:px-4 py-2.5 border-b border-line/60 bg-canvas/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5" role="tablist" aria-label="Volleybox iş kuyruğu sekmeleri">
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleTabChange(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border cursor-pointer ${
                  isSelected
                    ? "bg-primary text-primary-fg border-primary font-bold"
                    : "bg-surface text-ink-2 border-line/70 hover:text-white hover:bg-surface-raised"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-scoreboard tabular-nums font-bold border ${
                    isSelected ? "bg-black/25 text-white border-white/20" : tab.accentClass
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {!isMatchTab && availableCitiesForTab.length > 1 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="vb-queue-city-filter" className="text-[11px] text-ink-2 font-medium">
              İl:
            </label>
            <select
              id="vb-queue-city-filter"
              value={cityFilter}
              onChange={(e) => {
                setCityFilter(e.target.value);
                setVisibleLimit(DEFAULT_PAGE_SIZE);
              }}
              className="px-2 py-1 rounded-lg bg-surface-raised border border-line text-xs text-ink focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">Tüm İller ({activeItems.length})</option>
              {availableCitiesForTab.map((cName) => (
                <option key={cName} value={cName}>
                  {cName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Fikstür & Sonuçlar Benzeri Filtre ve Görünüm Barı */}
      {isMatchTab && baseMatchItems.length > 0 && (
        <div className="px-3.5 sm:px-4 pt-3 space-y-2.5">
          <div className="rounded-xl bg-surface-raised/60 border border-line/80 p-2.5 sm:p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2 justify-between">
              {/* Yaş Grubu Hızlı Seçimi */}
              <div className="inline-flex items-center p-0.5 rounded-xl bg-surface border border-line text-[11px]">
                {(["all", "Genç", "Yıldız"] as const).map((ag) => (
                  <button
                    key={ag}
                    type="button"
                    onClick={() => {
                      setAgeGroupFilter(ag);
                      setVisibleLimit(DEFAULT_PAGE_SIZE);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                      ageGroupFilter === ag
                        ? "bg-primary text-primary-fg"
                        : "text-ink-2 hover:text-white"
                    }`}
                  >
                    {ag === "all" ? "Tümü" : ag === "Genç" ? "Genç (U18)" : "Yıldız (U16)"}
                  </button>
                ))}
              </div>

              {/* Arama + Görünüm Kontrolü */}
              <div className="flex items-center gap-2 flex-1 min-w-[200px] justify-end">
                <div className="relative flex-1 max-w-xs">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setVisibleLimit(DEFAULT_PAGE_SIZE);
                    }}
                    placeholder="Takım, salon, grup veya il ara..."
                    aria-label="İş kuyruğunda ara"
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-surface border border-line text-xs text-ink placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Aramayı temizle"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-white cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {visibleMatchGroups.groups.length > 0 && (
                  <ViewControlDropdown
                    hasCities={visibleMatchGroups.cityNames.length > 1}
                    hasLeagues={visibleMatchGroups.ageSectionKeys.length > 0}
                    areCitiesCollapsed={cityCollapse.areAllCollapsed}
                    areLeaguesCollapsed={ageCollapse.areAllCollapsed}
                    onExpandCities={cityCollapse.expandAll}
                    onCollapseCities={cityCollapse.collapseAll}
                    onExpandLeagues={ageCollapse.expandAll}
                    onCollapseLeagues={ageCollapse.collapseAll}
                    themeColor="sky"
                  />
                )}
              </div>
            </div>

            {/* İl, Kategori, Salon Seçicileri */}
            <div className="flex flex-wrap items-center gap-2">
              {availableCitiesForTab.length > 1 && (
                <select
                  id="vb-queue-city-filter"
                  aria-label="İl filtresi"
                  value={cityFilter}
                  onChange={(e) => {
                    setCityFilter(e.target.value);
                    setVisibleLimit(DEFAULT_PAGE_SIZE);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-line text-xs text-ink focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="all">Tüm İller ({baseMatchItems.length})</option>
                  {availableCitiesForTab.map((cName) => (
                    <option key={cName} value={cName}>
                      {cName}
                    </option>
                  ))}
                </select>
              )}

              {availableCategories.length > 1 && (
                <select
                  aria-label="Kategori filtresi"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setVisibleLimit(DEFAULT_PAGE_SIZE);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-line text-xs text-ink focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="all">Tüm Kategoriler</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}

              {availableHalls.length > 1 && (
                <select
                  aria-label="Salon filtresi"
                  value={hallFilter}
                  onChange={(e) => {
                    setHallFilter(e.target.value);
                    setVisibleLimit(DEFAULT_PAGE_SIZE);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-line text-xs text-ink focus:outline-none focus:ring-1 focus:ring-primary max-w-[220px]"
                >
                  <option value="all">Tüm Salonlar</option>
                  {availableHalls.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              )}

              {isMatchFiltered && (
                <button
                  type="button"
                  onClick={resetMatchFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  <X size={11} />
                  <span>Filtreleri Sıfırla ({activeItems.length})</span>
                </button>
              )}
            </div>
          </div>

          {visibleMatchGroups.groups.length > 0 && (
            <CollapseControlBar
              variant="fixtures"
              cityCount={visibleMatchGroups.cityNames.length}
              leagueCount={visibleMatchGroups.ageSectionKeys.length}
              areAllCitiesCollapsed={cityCollapse.areAllCollapsed}
              areAllLeaguesCollapsed={ageCollapse.areAllCollapsed}
              onExpandCities={cityCollapse.expandAll}
              onCollapseCities={cityCollapse.collapseAll}
              onExpandLeagues={ageCollapse.expandAll}
              onCollapseLeagues={ageCollapse.collapseAll}
            />
          )}
        </div>
      )}

      {/* Queue Body */}
      <div className="p-3.5 sm:p-4 space-y-2">
        {activeItems.length === 0 ? (
          <div className="text-center py-6 bg-surface-raised/40 rounded-xl border border-line/50 text-xs text-ink-2">
            Bu kuyrukta bekleyen operatör işlemi bulunmuyor.
            {isPartialData && onEnsureFullData && (
              <span className="block mt-2">
                <button
                  type="button"
                  onClick={onEnsureFullData}
                  className="text-primary font-semibold underline cursor-pointer"
                >
                  Tüm 81 ili taramak için tam veriyi yükleyin
                </button>
              </span>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {activeTab === "missing_scores" &&
              renderCityGroupedMatches((m) => {
                const effCity = m.city || city || "";
                const vbHome = getResolvedVolleyboxTeamName(m.home_team, m.category, effCity);
                const vbAway = getResolvedVolleyboxTeamName(m.away_team, m.category, effCity);
                const vbHall = getResolvedVolleyboxHallName(m.hall, effCity, matches, m.volleybox?.vb_hall);
                const setsText = formatSetScoresForVolleybox(m.set_scores);
                const fullMatchText = formatMatchForVolleyboxCopy(m, effCity, matches);
                const vbUrl =
                  m.volleybox?.url ||
                  (m.volleybox?.match_id ? `https://women.volleybox.net/m${m.volleybox.match_id}` : null);
                const vbMatchesUrl = getVolleyboxTournamentMatchesUrl(m.category, effCity);
                const editUrl = vbMatchesUrl || vbUrl;

                return (
                  <div
                    key={m.id}
                    onClick={() => onSelectMatch?.(m)}
                    className="p-2.5 sm:p-3 bg-surface/40 hover:bg-surface-raised/80 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold uppercase text-[10px]">
                          {effCity || "Genel"}
                        </span>
                        <span className="font-scoreboard tabular-nums text-ink-2 font-semibold">
                          {m.date} {m.time}
                        </span>
                        <span className="text-ink-2 truncate">
                          {m.category}
                          {m.group ? ` · ${m.group}` : ""}
                        </span>
                      </div>
                      <div className="text-xs sm:text-[13px] font-bold text-white flex items-center gap-2 flex-wrap">
                        <span className="truncate">{vbHome}</span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-scoreboard tabular-nums">
                          {m.home_score} - {m.away_score}
                        </span>
                        <span className="truncate">{vbAway}</span>
                      </div>
                      {setsText && (
                        <div className="text-[11px] font-scoreboard tabular-nums text-ink-2">
                          Setler: <span className="text-ink font-semibold">{setsText}</span>
                        </div>
                      )}
                      {vbHall && (
                        <div className="text-[11px] text-ink-2 truncate">
                          Salon (VB): <span className="text-ink font-medium">{vbHall}</span>
                        </div>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-1.5 flex-wrap shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {setsText && renderCopyButton(`sets-${m.id}`, setsText, "Setleri Kopyala")}
                      {m.date && m.date !== "TBD" && renderCopyButton(`ms-date-${m.id}`, m.date, `Tarih (${m.date})`)}
                      {m.time && m.time !== "--:--" && renderCopyButton(`ms-time-${m.id}`, m.time, `Saat (${m.time})`)}
                      {vbHall && renderCopyButton(`ms-hall-${m.id}`, vbHall, "Salonu Kopyala")}
                      {renderCopyButton(`match-${m.id}`, fullMatchText, "Maçı Kopyala")}
                      {editUrl && (
                        <a
                          href={editUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Volleybox lig maçlar sekmesinde skoru gir"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold transition-colors"
                        >
                          <span>VB Maçlar Sekmesi</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}

            {activeTab === "discrepancies" &&
              renderCityGroupedMatches((m) => {
                const effCity = m.city || city || "";
                const vbHome = getResolvedVolleyboxTeamName(m.home_team, m.category, effCity);
                const vbAway = getResolvedVolleyboxTeamName(m.away_team, m.category, effCity);
                const vbHall = getResolvedVolleyboxHallName(m.hall, effCity, matches);
                const disc = m.volleybox?.discrepancy;
                const vbUrl =
                  m.volleybox?.url ||
                  (m.volleybox?.match_id ? `https://women.volleybox.net/m${m.volleybox.match_id}` : null);
                const vbMatchesUrl = getVolleyboxTournamentMatchesUrl(m.category, effCity);
                const editUrl = vbMatchesUrl || vbUrl;

                return (
                  <div
                    key={m.id}
                    onClick={() => onSelectMatch?.(m)}
                    className="p-2.5 sm:p-3 bg-amber-950/15 hover:bg-amber-950/30 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold uppercase text-[10px]">
                          {effCity || "Genel"}
                        </span>
                        <span className="text-ink-2 truncate">
                          {m.category}
                          {m.group ? ` · ${m.group}` : ""}
                        </span>
                      </div>
                      <div className="text-xs sm:text-[13px] font-bold text-white">
                        {vbHome} — {vbAway}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] font-scoreboard tabular-nums">
                        {disc?.date_diff && (
                          <span className="px-2 py-0.5 rounded bg-surface border border-amber-500/40 text-amber-200">
                            Tarih: {disc.vb_date || "?"} → <strong>{m.date}</strong>
                          </span>
                        )}
                        {disc?.time_diff && (
                          <span className="px-2 py-0.5 rounded bg-surface border border-amber-500/40 text-amber-200">
                            Saat: {disc.vb_time || "?"} → <strong>{m.time}</strong>
                          </span>
                        )}
                        {disc?.hall_diff &&
                          (!disc.vb_hall ||
                            (vbHall || m.hall).trim().toLocaleLowerCase("tr-TR") !==
                              disc.vb_hall.trim().toLocaleLowerCase("tr-TR")) && (
                          <span className="px-2 py-0.5 rounded bg-surface border border-amber-500/40 text-amber-200 font-sans">
                            Salon: {disc.vb_hall || "?"} → <strong>{vbHall || m.hall}</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 flex-wrap shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {m.date && m.date !== "TBD" && renderCopyButton(`disc-date-${m.id}`, m.date, `Tarih (${m.date})`)}
                      {m.time && m.time !== "--:--" && renderCopyButton(`disc-time-${m.id}`, m.time, `Saat (${m.time})`)}
                      {vbHall && renderCopyButton(`disc-hall-${m.id}`, vbHall, "Salonu Kopyala")}
                      {editUrl && (
                        <a
                          href={editUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Volleybox lig maçlar sekmesinde düzenle"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-[11px] font-bold transition-colors"
                        >
                          <span>VB&apos;de Düzenle (Maçlar)</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}

            {activeTab === "time_announced" &&
              renderCityGroupedMatches((m) => {
                const effCity = m.city || city || "";
                const vbHome = getResolvedVolleyboxTeamName(m.home_team, m.category, effCity);
                const vbAway = getResolvedVolleyboxTeamName(m.away_team, m.category, effCity);
                const vbHall = getResolvedVolleyboxHallName(m.hall, effCity, matches, m.volleybox?.vb_hall);
                const vbUrl =
                  m.volleybox?.url ||
                  (m.volleybox?.match_id ? `https://women.volleybox.net/m${m.volleybox.match_id}` : null);
                const vbMatchesUrl = getVolleyboxTournamentMatchesUrl(m.category, effCity);
                const editUrl = vbMatchesUrl || vbUrl;

                return (
                  <div
                    key={m.id}
                    onClick={() => onSelectMatch?.(m)}
                    className="p-2.5 sm:p-3 bg-teal-950/15 hover:bg-teal-950/30 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold uppercase text-[10px]">
                          {effCity || "Genel"}
                        </span>
                        <span className="text-ink-2 truncate">
                          {m.category}
                          {m.group ? ` · ${m.group}` : ""}
                        </span>
                      </div>
                      <div className="text-xs sm:text-[13px] font-bold text-white">
                        {vbHome} — {vbAway}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] font-scoreboard tabular-nums">
                        <span className="px-2 py-0.5 rounded bg-surface border border-teal-500/40 text-teal-200">
                          Saat: Belirtilmedi → <strong>{m.time}</strong>
                        </span>
                        {m.date && m.date !== "TBD" && (
                          <span className="text-ink-2">{m.date}</span>
                        )}
                        {vbHall && (
                          <span className="text-ink-2 font-sans truncate">· {vbHall}</span>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 flex-wrap shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {m.time && m.time !== "--:--" && renderCopyButton(`ta-time-${m.id}`, m.time, `Saat (${m.time})`)}
                      {m.date && m.date !== "TBD" && renderCopyButton(`ta-date-${m.id}`, m.date, `Tarih (${m.date})`)}
                      {vbHall && renderCopyButton(`ta-hall-${m.id}`, vbHall, "Salonu Kopyala")}
                      {editUrl && (
                        <a
                          href={editUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Volleybox lig maçlar sekmesinde saati gir"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 border border-teal-500/40 text-[11px] font-bold transition-colors"
                        >
                          <span>VB&apos;de Düzenle (Maçlar)</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}

            {activeTab === "unsynced" &&
              renderCityGroupedMatches((m) => {
                const effCity = m.city || city || "";
                const vbHome = getResolvedVolleyboxTeamName(m.home_team, m.category, effCity);
                const vbAway = getResolvedVolleyboxTeamName(m.away_team, m.category, effCity);
                const vbHall = getResolvedVolleyboxHallName(m.hall, effCity, matches, m.volleybox?.vb_hall);
                const leagueUrl = getVolleyboxLeagueMapping(m.category, effCity)?.volleybox_url;
                const vbMatchesUrl = getVolleyboxTournamentMatchesUrl(m.category, effCity) || leagueUrl;
                const setsText = formatSetScoresForVolleybox(m.set_scores);

                return (
                  <div
                    key={m.id}
                    onClick={() => onSelectMatch?.(m)}
                    className="p-2.5 sm:p-3 bg-surface/40 hover:bg-surface-raised/80 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold uppercase text-[10px]">
                          {effCity || "Genel"}
                        </span>
                        <span className="font-scoreboard tabular-nums text-ink font-semibold">
                          {m.date} {m.time}
                        </span>
                        <span className="text-ink-2 truncate">
                          {m.category}
                          {m.group ? ` · ${m.group}` : ""}
                        </span>
                      </div>
                      <div className="text-xs sm:text-[13px] font-bold text-white flex items-center gap-1.5 flex-wrap">
                        <span>{vbHome}</span>
                        <span className="text-ink-2 font-normal">-</span>
                        <span>{vbAway}</span>
                        {setsText && (
                          <span className="text-[11px] font-scoreboard tabular-nums text-emerald-300 font-semibold">
                            ({m.home_score}-{m.away_score}: {setsText})
                          </span>
                        )}
                      </div>
                      {vbHall && (
                        <div className="text-[11px] text-ink-2 truncate">
                          Salon (VB): <span className="text-ink font-medium">{vbHall}</span>
                          {vbHall !== m.hall && <span className="text-ink-3"> · TVF: {m.hall}</span>}
                        </div>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-1.5 flex-wrap shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {m.date && m.date !== "TBD" && renderCopyButton(`u-date-${m.id}`, m.date, `Tarih (${m.date})`)}
                      {m.time && m.time !== "--:--" && renderCopyButton(`u-time-${m.id}`, m.time, `Saat (${m.time})`)}
                      {renderCopyButton(`u-home-${m.id}`, vbHome, "Ev Sahibi")}
                      {renderCopyButton(`u-away-${m.id}`, vbAway, "Deplasman")}
                      {vbHall && renderCopyButton(`u-hall-${m.id}`, vbHall, "Salonu Kopyala")}
                      {setsText && renderCopyButton(`u-sets-${m.id}`, setsText, "Setler")}
                      {vbMatchesUrl && (
                        <a
                          href={vbMatchesUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Volleybox lig maçlar sekmesinde yeni maç ekle"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary border border-primary/30 text-[11px] font-bold transition-colors"
                        >
                          <span>VB Maçlar Sekmesi</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}

            {activeTab === "unmapped_teams" &&
              (activeItems.slice(0, visibleCount) as typeof workbench.unmappedTeams).map((item) => (
                <div
                  key={item.key}
                  className="p-2.5 sm:p-3 rounded-xl bg-surface-raised/60 border border-line/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold uppercase text-[10px]">
                        {item.city}
                      </span>
                      <span className="text-ink-2 truncate">{item.category}</span>
                      <span className="font-scoreboard tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-surface border border-line text-ink">
                        {item.matchCount} maç
                      </span>
                    </div>
                    <div className="text-xs sm:text-[13px] font-bold text-white truncate">
                      {item.teamName}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    {renderCopyButton(`unmap-${item.key}`, item.teamName, "Adı Kopyala")}
                    <a
                      href={item.volleyboxSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 text-[11px] font-bold transition-colors"
                    >
                      <Search size={11} />
                      <span>Volleybox&apos;ta Ara</span>
                      <ExternalLink size={11} />
                    </a>
                    {item.leagueVolleyboxUrl && (
                      <a
                        href={item.leagueVolleyboxUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-surface hover:bg-surface-muted text-ink border border-line text-[11px] font-semibold transition-colors"
                      >
                        <span>Turnuva</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                </div>
              ))}

            {activeTab === "standings_anomalies" &&
              (activeItems.slice(0, visibleCount) as typeof workbench.standingsAnomalies).map((item) => (
                <div
                  key={item.groupKey}
                  className="p-2.5 sm:p-3 rounded-xl bg-amber-950/15 border border-amber-500/35 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-white">{item.groupKey}</div>
                    <div className="flex items-center gap-1.5 text-[10px] font-scoreboard tabular-nums">
                      {item.forfeitMatchCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/40 font-bold">
                          {item.forfeitMatchCount} Hükmen (25-0)
                        </span>
                      )}
                      {item.discrepancyTeams.length > 0 && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/40 font-bold">
                          {item.discrepancyTeams.length} Takımda Fark
                        </span>
                      )}
                    </div>
                  </div>
                  {item.discrepancyTeams.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                      {item.discrepancyTeams.slice(0, 6).map((diff) => (
                        <div
                          key={diff.team}
                          className="px-2 py-1 rounded-lg bg-surface border border-line/60 flex items-center justify-between gap-2"
                        >
                          <span className="text-ink truncate font-medium">{diff.team}</span>
                          <span className="font-scoreboard tabular-nums text-amber-300 shrink-0">
                            TVF: {diff.tvfPlayed}O/{diff.tvfWon}G · Maç: {diff.calcPlayed}O/{diff.calcWon}G
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}

            {hasMore && (
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + DEFAULT_PAGE_SIZE)}
                className="w-full py-2 rounded-xl bg-surface-raised hover:bg-surface-muted border border-line text-xs font-semibold text-primary transition-colors cursor-pointer"
              >
                Daha Fazla Göster ({activeItems.length - visibleCount} kayıt daha)
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
