import type { Match } from "@/types/fixture";
import {
  buildVolleyboxWorkbenchData,
  formatMatchForVolleyboxCopy,
  getVolleyboxTournamentMatchesUrl,
} from "@/utils/volleyboxWorkbench";

export type TodoKind = "score" | "match" | "diff";

export interface TodoItem {
  key: string;
  kind: TodoKind;
  city: string;
  category: string;
  date: string;
  time: string;
  home: string;
  away: string;
  score: string;
  detail: string;
  url: string | null;
  copyText: string;
  /** Bugün veya sonrası: henüz girilmesi beklenmiyor. */
  upcoming: boolean;
}

function describeDiff(match: Match): string {
  const d = match.volleybox?.discrepancy;
  if (!d) return "";
  return [
    d.date_diff && `Volleybox tarihi: ${d.vb_date}`,
    d.time_diff && `Volleybox saati: ${d.vb_time}`,
    d.hall_diff && `Volleybox salonu: ${d.vb_hall}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Volleybox'ta elle yapılacak işler: önce skorlar, sonra eksik maçlar, sonra farklar. */
export function buildTodoList(matches: Match[], todayStr: string): TodoItem[] {
  const data = buildVolleyboxWorkbenchData(matches, undefined, undefined, todayStr);

  const toItem = (kind: TodoKind) => (match: Match): TodoItem => ({
    key: `${kind}:${match.city ?? ""}:${match.id}`,
    kind,
    city: match.city ?? "",
    category: match.category,
    date: match.date,
    time: match.time,
    home: match.home_team,
    away: match.away_team,
    score: match.score ?? "",
    detail: kind === "diff" ? describeDiff(match) : match.hall ?? "",
    url:
      kind === "match"
        ? getVolleyboxTournamentMatchesUrl(match.category, match.city)
        : match.volleybox?.url ?? null,
    copyText: formatMatchForVolleyboxCopy(match, match.city, matches),
    upcoming: kind === "match" && match.date >= todayStr,
  });

  return [
    ...data.missingScores.map(toItem("score")),
    ...data.unsynced.map(toItem("match")),
    ...data.discrepancies.map(toItem("diff")),
  ];
}
