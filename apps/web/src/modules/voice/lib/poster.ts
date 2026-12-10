/** The waiting-room poster for a scheduled meeting: shows from 12 minutes before the start until it starts. */

const MINUTE = 60_000;
export const POSTER_AHEAD_MS = 12 * MINUTE;
/** The first join alert goes out this long before the start (the API sends it, see apps/api meetings/alerts). The channel row counts down from then. */
export const FIRST_ALERT_MS = 10 * MINUTE;

export type PosterPhase = { phase: "hidden" } | { phase: "countdown"; msLeft: number };

export function posterPhase(startIso: string, now: number): PosterPhase {
  const left = Date.parse(startIso) - now;
  if (Number.isNaN(left) || left <= 0 || left > POSTER_AHEAD_MS) return { phase: "hidden" };
  return { phase: "countdown", msLeft: left };
}

/** "11:42", "0:09". Rounds up so it reads 0:01 until the very last second. */
export function formatCountdown(msLeft: number): string {
  const total = Math.max(0, Math.ceil(msLeft / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** "Starts in 12 minutes" for a screen reader, which should not hear every second. */
export function spokenCountdown(msLeft: number): string {
  const minutes = Math.max(1, Math.ceil(msLeft / MINUTE));
  return minutes === 1 ? "Starts in about 1 minute" : `Starts in about ${minutes} minutes`;
}

/**
 * What a voice channel row says about its booked meeting. More than 10 minutes ahead (before the first join alert):
 * the start time. From the first alert: a countdown. At the start: "Meeting now".
 */
export function channelMeetingState(startMs: number, now: number): { kind: "time" } | { kind: "countdown"; msLeft: number } | { kind: "now" } {
  const left = startMs - now;
  if (left <= 0) return { kind: "now" };
  if (left <= FIRST_ALERT_MS) return { kind: "countdown", msLeft: left };
  return { kind: "time" };
}
