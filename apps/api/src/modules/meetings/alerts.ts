/*
 * Join alerts for a meeting held in a Big Brain voice room: one notification 10 minutes before and one 5 minutes
 * before. The job runs every minute; each stage is sent once (meeting_reminders_sent holds "t10:<id>" and "t5:<id>").
 * The waiting-room poster opens 12 minutes before the start, so people see it before the first alert.
 */

const MINUTE = 60_000;

export type AlertStage = "t10" | "t5";

/** How long before the start the waiting-room poster shows. Two minutes before the first alert. */
export const POSTER_AHEAD_MS = 12 * MINUTE;

/** The alert that is due now: "t5" in the last 5 minutes, "t10" from 10 to 5 minutes before, else none. */
export function dueStage(startMs: number, now: number): AlertStage | null {
  const left = startMs - now;
  if (left <= 0) return null;
  if (left <= 5 * MINUTE) return "t5";
  if (left <= 10 * MINUTE) return "t10";
  return null;
}

export function alertKey(stage: AlertStage, meetingId: string): string {
  return `${stage}:${meetingId}`;
}

export function alertTitle(stage: AlertStage, title: string): string {
  return `${title} starts in ${stage === "t10" ? 10 : 5} minutes`;
}

/** Where the alert opens: the room, joined at once, muted, camera off. */
export function joinLink(roomId: string): string {
  return `/chat/?v=${encodeURIComponent(roomId)}&join=1`;
}
