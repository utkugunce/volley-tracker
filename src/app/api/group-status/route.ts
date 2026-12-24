import { NextResponse } from "next/server";
import { computeGroupStatusList, GROUP_STATUS_CONFIGS, GroupStatusKey, GroupStatusItem } from "@/utils/groupStatus";
import { slugify } from "@/utils/slugify";
import { getAllCitiesList } from "@/utils/cityHelper";
import { readAllCityFiles, type CityFileEntry } from "@/utils/cityFiles";
import { toErrorLike } from "@/utils/errors";
import type { Match, StandingItem } from "@/types/fixture";

export const dynamic = "force-dynamic";

let memo: { source: CityFileEntry[]; groups: GroupStatusItem[] } | null = null;

/** Tüm illerin grup listesi; il dosyaları yeniden okunana kadar bir kez hesaplanır (~100 ms). */
function getGroupStatuses(): GroupStatusItem[] {
  const source = readAllCityFiles();
  if (memo?.source === source) return memo.groups;

  const matches: Match[] = [];
  const standings: Record<string, StandingItem[]> = {};
  for (const { slug, data } of source) {
    const cityName = data.city || slug;
    for (const m of data.matches || []) matches.push(m.city ? m : { ...m, city: cityName });
    for (const [key, table] of Object.entries(data.standings || {})) standings[`${cityName} - ${key}`] = table;
  }
  const groups = computeGroupStatusList(matches, standings, getAllCitiesList());
  memo = { source, groups };
  return groups;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const filterCity = searchParams.get("city")?.toLowerCase();

    let groupList = getGroupStatuses();

    if (filterCity && filterCity !== "all" && filterCity !== "tumu" && filterCity !== "turkiye") {
      groupList = groupList.filter((g) => slugify(g.city) === filterCity || g.citySlug === filterCity);
    }

    // Status summary counts
    const summary: Record<GroupStatusKey, number> = {
      all_dated_entered: 0,
      partial: 0,
      not_entered: 0,
      no_matches: 0,
      teams_only: 0,
      all_program_entered: 0,
      finished: 0,
    };

    for (const item of groupList) {
      if (summary[item.statusKey] !== undefined) {
        summary[item.statusKey]++;
      }
    }

    return NextResponse.json(
      {
        success: true,
        totalGroups: groupList.length,
        groups: groupList,
        summary,
        updatedAt: new Date().toISOString(),
      },
      {
        headers: {
          // Veri yalnızca deploy ile değişir; uzun CDN önbelleği Fast Origin Transfer kotasını korur.
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (err) {
    console.error("API group-status error:", err);
    return NextResponse.json(
      { success: false, error: toErrorLike(err).message || "Grup durumları alınamadı" },
      { status: 500 }
    );
  }
}
