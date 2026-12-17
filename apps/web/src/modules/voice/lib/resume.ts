/*
 * A page that reloads on its own (a new release was deployed, a chunk failed to load, the browser swapped the page)
 * takes the call with it. This remembers, per tab (sessionStorage, so closing the tab forgets it), which room the
 * tab was in. The page marks it when it goes away; if it comes back within RESUME_WINDOW_MS the app joins the
 * same room again by itself, with the same mute state.
 */

export const RESUME_KEY = "bb:voice-resume";
export const RESUME_WINDOW_MS = 90_000;

export interface ResumeRecord {
  roomId: string;
  muted: boolean;
  /** When the page went away. Null while the page is still open. */
  leftAt: number | null;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function store(): Store | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function saveResume(record: ResumeRecord, s: Store | null = store()): void {
  try {
    s?.setItem(RESUME_KEY, JSON.stringify(record));
  } catch {
    // Storage full or blocked: the call simply does not resume.
  }
}

export function clearResume(s: Store | null = store()): void {
  try {
    s?.removeItem(RESUME_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** The room to rejoin, once: reading it clears it. Null when there is none or it is too old. */
export function takeResume(now: number, s: Store | null = store()): ResumeRecord | null {
  if (!s) return null;
  let record: ResumeRecord | null = null;
  try {
    const raw = JSON.parse(s.getItem(RESUME_KEY) ?? "null") as Partial<ResumeRecord> | null;
    if (raw && typeof raw.roomId === "string" && raw.roomId) {
      record = { roomId: raw.roomId, muted: raw.muted === true, leftAt: typeof raw.leftAt === "number" ? raw.leftAt : null };
    }
  } catch {
    record = null;
  }
  clearResume(s);
  if (!record || record.leftAt === null || now - record.leftAt > RESUME_WINDOW_MS || now < record.leftAt) return null;
  return record;
}
