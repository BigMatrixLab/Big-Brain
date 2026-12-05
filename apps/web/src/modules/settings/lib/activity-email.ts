import { ACTIVITY_EVENTS, ACTIVITY_GROUPS, isActivityEvent } from "@big-brain/shared";
import type { ActivityEmailModeValue, ActivityEmailSettings, EmailBudget } from "@big-brain/types";

export type EventChange = { event: string; mode: ActivityEmailModeValue };

export const MODE_OPTIONS: Array<{ value: ActivityEmailModeValue; label: string }> = [
  { value: "instant", label: "Instant" },
  { value: "hourly", label: "Hourly digest" },
  { value: "daily", label: "Daily digest (18:00 Dhaka)" },
  { value: "off", label: "Off" },
];

export function budgetLine(budget: EmailBudget): string {
  return `${budget.sentToday} of ${budget.limit} emails sent today.`;
}

export interface ActivityGroupRows {
  id: string;
  label: string;
  rows: Array<{ event: string; label: string; mode: ActivityEmailModeValue }>;
}

/** The settings grouped as the catalog lists them. Events the web app does not know are left out. */
export function groupRows(settings: ActivityEmailSettings): ActivityGroupRows[] {
  const modes = new Map(settings.events.map((e) => [e.event, e.mode]));
  return ACTIVITY_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    rows: Object.entries(ACTIVITY_EVENTS)
      .filter(([, meta]) => meta.group === group.id)
      .map(([event, meta]) => ({ event, label: meta.label, mode: modes.get(event) ?? "instant" })),
  })).filter((group) => group.rows.length > 0);
}

/** The changes that would set every event in a group to `mode`, leaving out events already there. */
export function changesForGroup(group: ActivityGroupRows, mode: ActivityEmailModeValue): EventChange[] {
  return group.rows.filter((row) => row.mode !== mode).map((row) => ({ event: row.event, mode }));
}

export function applyChanges(settings: ActivityEmailSettings, changes: EventChange[]): ActivityEmailSettings {
  const next = new Map(changes.map((c) => [c.event, c.mode]));
  return { ...settings, events: settings.events.map((e) => (next.has(e.event) ? { ...e, mode: next.get(e.event) as ActivityEmailModeValue } : e)) };
}

/** The changes that put the same events back as they were in `before`. */
export function revertChanges(before: ActivityEmailSettings, changes: EventChange[]): EventChange[] {
  const modes = new Map(before.events.map((e) => [e.event, e.mode]));
  return changes.flatMap((c) => (isActivityEvent(c.event) && modes.has(c.event) ? [{ event: c.event, mode: modes.get(c.event) as ActivityEmailModeValue }] : []));
}

/** "Set all to Daily digest" wording for the menu and the toast. */
export function modeName(mode: ActivityEmailModeValue): string {
  return MODE_OPTIONS.find((m) => m.value === mode)?.label.replace(" (18:00 Dhaka)", "") ?? mode;
}
