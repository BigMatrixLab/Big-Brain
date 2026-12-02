import { eachDayKey, isWorkingDay } from "@big-brain/shared";
import type { LeaveAvailability, LeaveAvailabilityQuery } from "@big-brain/types";
import { people } from "../mock/fixtures";
import { invalid, mockRead } from "../mock/transport";
import type { LeaveApi } from "./leave";
import { holidayDays, state } from "./leave-mock";

/** The server's limits (packages/validation/src/cross-module.ts). */
const MAX_PEOPLE = 50;
const MAX_DAYS = 62;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function check(query: LeaveAvailabilityQuery): string[] {
  const ids = [...new Set((query.userIds ?? []).map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) invalid("Say which people to check.", { userIds: "required" });
  if (ids.length > MAX_PEOPLE) invalid(`Ask about ${MAX_PEOPLE} people or fewer at a time.`, { userIds: "max" });
  const { from, to } = query;
  if (!DAY.test(from ?? "") || !DAY.test(to ?? "") || Number.isNaN(Date.parse(`${from}T00:00:00Z`)) || Number.isNaN(Date.parse(`${to}T00:00:00Z`))) {
    invalid("Use real dates like 2026-11-20.", { from: "format", to: "format" });
  }
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days < 1) invalid("The end date must be on or after the start date.", { to: "order" });
  if (days > MAX_DAYS) invalid(`Ask for ${MAX_DAYS} days or fewer at a time.`, { to: "max" });
  return ids;
}

/**
 * GET /v1/leave/availability in the mock. Approved, full-day leave only, working days that are not holidays,
 * the same for every viewer (names and days, never the type or reason). Deactivated people are listed apart.
 */
export function mockLeaveAvailability(): Pick<LeaveApi, "availability"> {
  return {
    availability: (query) =>
      mockRead(() => {
        const ids = check(query);
        const known = ids.flatMap((id) => {
          const person = people.find((p) => p.id === id);
          return person ? [person] : [];
        });
        const inactive = known.filter((p) => p.status === "deactivated").map((p) => p.id);
        const onLeave = known
          .filter((p) => p.status !== "deactivated")
          .flatMap((p) => {
            const holidays = holidayDays(p.id);
            const days = new Set<string>();
            for (const r of state().requests.filter((x) => x.userId === p.id && x.status === "approved" && x.startOn <= query.to && x.endOn >= query.from)) {
              for (const day of eachDayKey(r.startOn < query.from ? query.from : r.startOn, r.endOn > query.to ? query.to : r.endOn)) {
                if (isWorkingDay(day) && !holidays.has(day)) days.add(day);
              }
            }
            return days.size > 0 ? [{ userId: p.id, name: p.name, days: [...days].sort() }] : [];
          });
        return { from: query.from, to: query.to, onLeave, inactive } satisfies LeaveAvailability;
      }),
  };
}
