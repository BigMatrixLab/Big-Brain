import type { LogBookGridRow, LogBookGridState } from "@big-brain/types";

/** States the grid can be filtered to, from `?status=` (the Dashboard's Log Book numbers link here). */
export const TEAM_FILTER_STATES = ["submitted", "late", "missing", "open"] as const;
export type TeamFilterState = (typeof TEAM_FILTER_STATES)[number];

export interface TeamFilter {
  /** Week start, "YYYY-MM-DD". Empty means the current week. */
  week: string;
  status: TeamFilterState | null;
}

export const NO_TEAM_FILTER: TeamFilter = { week: "", status: null };

const WEEK = /^\d{4}-\d{2}-\d{2}$/;

/** Reads `?week=YYYY-MM-DD&status=submitted|late|missing|open`. Anything else is ignored. */
export function parseTeamFilter(params: { get(name: string): string | null }): TeamFilter {
  const status = params.get("status");
  const week = params.get("week") ?? "";
  const known = (TEAM_FILTER_STATES as readonly string[]).includes(status ?? "");
  if (!known) return NO_TEAM_FILTER;
  return { week: WEEK.test(week) ? week : "", status: status as TeamFilterState };
}

/** True when the row's state in `weekId` is the filter's status. Without a status every row passes. */
export function matchesTeamFilter(row: Pick<LogBookGridRow, "states">, filter: TeamFilter, weekId: string): boolean {
  if (!filter.status) return true;
  const state: LogBookGridState | undefined = row.states[filter.week || weekId];
  return state === filter.status;
}

const STATUS_WORD: Record<TeamFilterState, string> = { submitted: "Submitted", late: "Filled in late", missing: "Missing", open: "Open" };

export function teamFilterStatusLabel(status: TeamFilterState): string {
  return STATUS_WORD[status];
}
