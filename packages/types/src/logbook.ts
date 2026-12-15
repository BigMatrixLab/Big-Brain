// Types for the logbook module.
import type { EntityId, PersonRef } from "./core";

/**
 * A Log Book week (Sunday to Thursday, Dhaka) as the API sends it.
 * Use `logWeekFor`, `logWeekNumber` and friends in @big-brain/shared for the date rules.
 */
export interface LogBookWeek {
  /** "2026-11-15": the Dhaka date of the Sunday that starts the week. */
  weekId: string;
  /** UTC ISO instant of Sunday 00:00 Dhaka. */
  start: string;
  /** UTC ISO instant of the end of Thursday (23:59:59.999 Dhaka). Entries after it are Late. */
  end: string;
}

/**
 * The state of one person's week.
 * - draft: this week, not submitted yet (with or without lines)
 * - submitted: submitted by Thursday 23:59 Dhaka
 * - late: submitted after the week ended
 * - missing: the week ended and nothing was submitted (a saved draft does not count)
 * - exempt: the person does not write a Log Book (the CEO)
 */
export type LogBookStatus = "draft" | "submitted" | "late" | "missing" | "exempt";

/** One bullet line. */
export interface LogBookLine {
  id: string;
  text: string;
  /** Dhaka day key ("2026-11-16") the line was first written. Set by the API; new lines may leave it out. */
  day?: string;
}

/** A person's entry for one week. Returned for weeks with nothing written too. */
export interface LogBookEntry extends LogBookWeek {
  /** Entry id once something was saved, else null. */
  id: string | null;
  person: PersonRef;
  status: LogBookStatus;
  lines: LogBookLine[];
  /** First submission, UTC ISO. Null until submitted. */
  submittedAt: string | null;
  /** Last save of the lines (draft or edit), UTC ISO. */
  savedAt: string | null;
  /** Edits after the first submission. Each is a version in the history. */
  editCount: number;
  /** True when the Thursday job filled this entry from the person's cards. */
  autoFilled: boolean;
  /** True when the signed-in person may write this entry: their own, and not exempt. */
  editable: boolean;
  /** The earliest week this person must log (the Log Book start or their first week), for week navigation. */
  firstWeekId: string;
  /** Server time of the response, UTC ISO. Deadlines use it, not the device clock. */
  now: string;
}

/** A line of the week list (My Log Book's past weeks). */
export interface LogBookWeekSummary extends LogBookWeek {
  status: LogBookStatus;
  lineCount: number;
  submittedAt: string | null;
  editCount: number;
}

export interface LogBookWeekQuery {
  /** Sunday's Dhaka date. Defaults to this week. */
  weekId?: string;
  /** Another person's log (Admin and Superadmin only). Defaults to the signed-in person. */
  personId?: string;
}

export interface LogBookWeeksQuery {
  personId?: string;
  /** How many weeks back, this week included. */
  count: number;
}

export interface LogBookSaveInput {
  weekId: string;
  /** The full list of lines; empty lines are dropped. */
  lines: Pick<LogBookLine, "id" | "text">[];
}

/** One saved version in the edit history: the first submission and every edit after it. */
export interface LogBookVersion {
  id: string;
  /** 1 is the first submission. */
  number: number;
  kind: "submitted" | "edited";
  at: string;
  by: PersonRef;
  /** Saved after the week's Thursday 23:59 Dhaka. */
  afterDeadline: boolean;
  lines: string[];
}

export interface LogBookHistoryQuery {
  weekId: string;
  personId?: string;
}

/** A cell of the Admin grid. "open" is this week, not submitted yet. */
export type LogBookGridState = "submitted" | "late" | "missing" | "open" | "exempt" | "future";

export interface LogBookGridRow {
  person: PersonRef & { entityIds: EntityId[]; title?: string };
  /** State per week id, for the weeks in `LogBookTeam.weeks`. */
  states: Record<string, LogBookGridState>;
  /** Weeks still missing, over everything this person must log (not only the weeks shown). */
  missingCount: number;
  /** The oldest week still missing, to open from the list. */
  oldestMissingWeekId: string | null;
}

export interface LogBookTeamQuery {
  entity?: "all" | EntityId;
  weeks: 6 | 10;
}

export interface LogBookTeam {
  /** Oldest first, ending with this week. */
  weeks: LogBookWeek[];
  currentWeekId: string;
  /** People who write a Log Book (the CEO is left out), sorted by name. */
  rows: LogBookGridRow[];
  summary: {
    /** People in the grid. */
    people: number;
    /** Submitted this week, on time. */
    submittedThisWeek: number;
    /** Missed weeks filled in late during this week. */
    lateThisWeek: number;
    /** People with at least one missing week. */
    peopleMissing: number;
    /** Missing weeks across everyone. */
    weeksMissing: number;
  };
  now: string;
}

export interface LogBookRemindInput {
  entity?: "all" | EntityId;
}

export interface LogBookRemindResult {
  /** People emailed: everyone in the entity with at least one missing week. */
  sent: number;
}

/** A line suggested from a card the person moved to Done that week. */
/** Where a card stands when the Log Book imports it. To do cards are not imported. */
export type LogBookCardStage = "todo" | "progress" | "review" | "done";

export interface LogBookSuggestion {
  text: string;
  cardId: string;
  projectName: string;
  status: LogBookCardStage;
}
