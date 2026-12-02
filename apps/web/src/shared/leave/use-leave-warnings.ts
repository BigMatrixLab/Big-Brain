"use client";

import { useEffect, useMemo, useState } from "react";
import type { LeaveAvailability } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { api } from "@/shared/api/client";
import { leaveWarningLines, type LeaveWarningPerson } from "./leave-warnings";

const DEBOUNCE_MS = 400;
/** The server answers about at most this many people at once. */
const MAX_PEOPLE = 50;

export interface UseLeaveWarningsInput {
  /** The people the form is about to save (assignees, invitees). */
  people: readonly LeaveWarningPerson[];
  /** The day that matters (a card's due day, a meeting's day), or null until it is known. */
  day: string | null;
  /** More people to learn about in the same call, such as everyone a picker offers. Only `inactive` comes back for them. */
  alsoCheck?: readonly string[];
  /** Turn the check off (read-only forms). */
  enabled?: boolean;
}

export interface LeaveWarnings {
  /** One line per person, ready to show above the save button. Empty when there is nothing to warn about. */
  lines: string[];
  /** Deactivated people among `people` and `alsoCheck`, for pickers to leave out. */
  inactiveIds: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Leave and deactivation warnings for a form (GET /v1/leave/availability). A warning only: saving still works.
 * The call waits until the people and day have stayed the same for a moment, and is not repeated when nothing
 * relevant changed. A failed call shows nothing. The last answer stays visible while the next one loads.
 */
export function useLeaveWarnings({ people, day, alsoCheck = [], enabled = true }: UseLeaveWarningsInput): LeaveWarnings {
  const ids = [...new Set([...people.map((p) => p.id), ...alsoCheck])].sort().slice(0, MAX_PEOPLE);
  // With no day yet, the call only learns who is deactivated, and only when there is a picker to filter.
  const askDay = day ?? (alsoCheck.length > 0 ? dhakaDayKey(Date.now()) : null);
  const wanted = enabled && ids.length > 0 && askDay ? JSON.stringify({ ids, day: askDay }) : "";
  const [key, setKey] = useState(wanted);
  const [answer, setAnswer] = useState<LeaveAvailability | null>(null);

  useEffect(() => {
    if (wanted === key) return;
    if (!wanted) {
      setKey("");
      setAnswer(null);
      return;
    }
    const timer = setTimeout(() => setKey(wanted), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [wanted, key]);

  useEffect(() => {
    if (!key) return;
    const query = JSON.parse(key) as { ids: string[]; day: string };
    let cancelled = false;
    api.leave
      .availability({ userIds: query.ids, from: query.day, to: query.day })
      .then((data) => !cancelled && setAnswer(data))
      .catch(() => !cancelled && setAnswer(null));
    return () => {
      cancelled = true;
    };
  }, [key]);

  const peopleKey = people.map((p) => `${p.id}:${p.name}`).join("|");
  return useMemo(() => {
    if (!answer || !wanted) return { lines: [], inactiveIds: NONE };
    return {
      lines: leaveWarningLines(answer, people, { showLeave: day !== null }),
      inactiveIds: new Set(answer.inactive),
    };
    // `people` is compared by content through `peopleKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer, wanted, peopleKey, day]);
}
