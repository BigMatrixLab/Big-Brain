import type { DraftField } from "../lib/form";

/** DOM ids of the meeting form's fields, so errors can focus them. */
export const FIELD_IDS: Record<DraftField, string> = {
  title: "meeting-title",
  projectId: "meeting-project",
  date: "meeting-date",
  startTime: "meeting-start",
  endTime: "meeting-end",
  link: "meeting-link",
  place: "meeting-place",
  inviteeIds: "meeting-invitees",
  agenda: "meeting-agenda",
  repeatEvery: "meeting-repeat-every",
  repeatEnds: "meeting-repeat-ends",
  repeatUntil: "meeting-repeat-until",
  repeatCount: "meeting-repeat-count",
};
