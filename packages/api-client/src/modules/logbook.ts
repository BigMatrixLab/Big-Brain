import type { LogBookWeek } from "@big-brain/types";
import { logWeekFor, shiftLogWeek, type LogWeek } from "@big-brain/shared";
import type { Http } from "../http";
import { FIXTURE_NOW } from "../mock/fixtures";
import { mockList, viewer } from "../mock/transport";

// The logbook module's API. Add methods to LogBookApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

export interface LogBookApi {
  /**
   * Past weeks the signed-in person has not logged, oldest first. Always empty
   * for people exempt from the Log Book (the CEO). Drives the sign-in modal.
   */
  missingWeeks(): Promise<LogBookWeek[]>;
}

// ---------- Mock ----------

/** Who has missing weeks in the fixtures, and how many weeks back. */
const MISSING_WEEKS_BACK: Record<string, number[]> = {
  usr_misbah: [3, 1],
  usr_nadia: [1],
  usr_imran: [2, 1],
  usr_rafi: [1],
};

function toApiWeek(week: LogWeek): LogBookWeek {
  return { weekId: week.id, start: week.start.toISOString(), end: week.end.toISOString() };
}

/** Missing weeks for a fixture person, relative to FIXTURE_NOW. Shared with the notifications mock. */
export function mockMissingWeeksFor(personId: string): LogBookWeek[] {
  const current = logWeekFor(FIXTURE_NOW);
  return (MISSING_WEEKS_BACK[personId] ?? []).map((back) => toApiWeek(shiftLogWeek(current, -back)));
}

export function mockLogBookApi(): LogBookApi {
  return {
    missingWeeks: () =>
      mockList(
        () => {
          const who = viewer();
          return who.logBookExempt ? [] : mockMissingWeeksFor(who.id);
        },
        () => [],
      ),
  };
}

// ---------- HTTP ----------

export function httpLogBookApi(http: Http): LogBookApi {
  return {
    missingWeeks: () => http.get("/v1/me/logbook/missing"),
  };
}
