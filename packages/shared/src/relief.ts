import { dhakaToUtc } from "./time";

/** Due dates are the end of the working day: UTC ISO for 18:00 Dhaka on the due day ("2026-11-19"). */
export function dueAtFromDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return dhakaToUtc(y, m, d, 18, 0).toISOString();
}

/** A card's Point of No Return: 24 hours before it is due. From then on an assignee can no longer ask for relief. */
export function noReturnAt(dueOn: string | null): string | null {
  return dueOn === null ? null : new Date(Date.parse(dueAtFromDay(dueOn)) - 86_400_000).toISOString();
}

export function pastNoReturn(at: string | null, now: number): boolean {
  return at !== null && now >= Date.parse(at);
}

export const RELIEF_REASON_MIN = 10;
export const RELIEF_REASON_MAX = 1000;
