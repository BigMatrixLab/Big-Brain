import type { DashboardTeamMember, EntityDashboard } from "@big-brain/types";
import { displayDayKey, formatShortDate } from "@big-brain/shared";
import { matrixWeeks } from "../lib/dashboard-format";

export const LEVEL_WORD: Record<DashboardTeamMember["level"], string> = { member: "Members", admin: "Admins", superadmin: "Superadmins" };

/** Each week's Log Book: how many logged (on time or late) of those who had to. */
export function weeklyLogged(data: EntityDashboard): { id: string; label: string; logged: number; counted: number }[] {
  return matrixWeeks(data.logBook.weeks).map((week) => {
    const states = data.logBook.people.map((row) => row.weeks[week.id] ?? "future");
    const counted = states.filter((s) => s !== "exempt" && s !== "future").length;
    const logged = states.filter((s) => s === "submitted" || s === "late").length;
    return { id: week.id, label: week.label, logged, counted };
  });
}

/** Meetings per Dhaka day for the next 7 days, today first. */
export function meetingsByDay(meetings: readonly { start: string }[], now: number): { id: string; label: string; value: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const at = now + i * 86_400_000;
    const key = displayDayKey(at);
    return {
      id: key,
      label: formatShortDate(at).slice(0, 3),
      value: meetings.filter((m) => displayDayKey(m.start) === key).length,
    };
  });
}
