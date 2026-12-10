import type { Meeting, MeetingInput, MeetingKind } from "@big-brain/types";
import { dhakaDayKey, formatTime24 } from "@big-brain/shared";
import { NO_REPEAT, repeatDraftFrom, repeatDraftToRule, repeatEndProblem, validateRepeatField, type RepeatDraft } from "./recurrence";
import { addMinutesToTime, dhakaInputToIso, isoToDhakaInputs, minutesBetween } from "./time";

/** The "New meeting" and "Edit meeting" form, as typed. Times are Dhaka wall-clock. */
export interface MeetingDraft {
  title: string;
  /** "" for a meeting outside any project. */
  projectId: string;
  /** "YYYY-MM-DD" in Dhaka. */
  date: string;
  /** "HH:MM" in Dhaka. */
  startTime: string;
  endTime: string;
  kind: MeetingKind;
  link: string;
  place: string;
  inviteeIds: string[];
  agenda: string;
  postToChannel: boolean;
  repeat: RepeatDraft;
}

export type DraftField =
  | "title"
  | "projectId"
  | "date"
  | "startTime"
  | "endTime"
  | "link"
  | "place"
  | "inviteeIds"
  | "agenda"
  | "repeatEvery"
  | "repeatEnds"
  | "repeatUntil"
  | "repeatCount";
export type DraftErrors = Partial<Record<DraftField, string>>;

export interface DraftRules {
  /** Current time, to block start times in the past. */
  now: string | number | Date;
  /** Members who lead a project must pick one; Admins may leave it empty. */
  projectRequired: boolean;
  /** When editing, an unchanged start in the past is allowed. */
  originalStart?: string;
  /** False for "This meeting" edits of a series, where the repeat fields are hidden. */
  repeatEditable?: boolean;
}

import { roomIdFromLink } from "@/modules/voice/lib/room-link";

const HTTPS = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
export const TITLE_MAX = 120;
/** How long a new meeting is taken to last. The form only asks for the start; this keeps the end after it. */
export const DEFAULT_LENGTH_MINUTES = 120;
export const AGENDA_LIMIT = 4000;

/** A fresh draft: the next full hour today, or 10:00 tomorrow after 17:00 Dhaka. */
export function emptyDraft(now: string | number | Date, projectId = ""): MeetingDraft {
  const at = new Date(now).getTime();
  const nextHour = Number(formatTime24(at).slice(0, 2)) + 1;
  const late = nextHour > 17;
  const date = dhakaDayKey(late ? at + 86_400_000 : at);
  const startTime = late ? "10:00" : `${String(Math.max(nextHour, 9)).padStart(2, "0")}:00`;
  return {
    title: "",
    projectId,
    date,
    startTime,
    endTime: addMinutesToTime(startTime, DEFAULT_LENGTH_MINUTES),
    kind: "online",
    link: "",
    place: "",
    inviteeIds: [],
    agenda: "",
    postToChannel: false,
    repeat: { ...NO_REPEAT },
  };
}

/** The edit form for an existing meeting. */
export function draftFromMeeting(meeting: Meeting): MeetingDraft {
  const start = isoToDhakaInputs(meeting.start);
  const end = isoToDhakaInputs(meeting.end);
  return {
    title: meeting.title,
    projectId: meeting.project?.id ?? "",
    date: start.date,
    startTime: start.time,
    endTime: end.date === start.date ? end.time : "23:59",
    kind: meeting.kind,
    link: meeting.link ?? "",
    place: meeting.place ?? "",
    inviteeIds: meeting.invitees.map((i) => i.person.id),
    agenda: meeting.agenda,
    postToChannel: meeting.postedToChannel,
    repeat: repeatDraftFrom(meeting.series?.recurrence ?? null),
  };
}

/** Start and end as UTC ISO, or null while the date or times are incomplete. */
export function draftTimes(draft: Pick<MeetingDraft, "date" | "startTime" | "endTime">): { start: string; end: string } | null {
  const start = dhakaInputToIso(draft.date, draft.startTime);
  const end = dhakaInputToIso(draft.date, draft.endTime);
  if (!start || !end || Date.parse(end) <= Date.parse(start)) return null;
  return { start, end };
}

/** One field's problem, phrased as how to fix it. Runs on blur and on submit. */
export function validateField(field: DraftField, draft: MeetingDraft, rules: DraftRules): string | undefined {
  switch (field) {
    case "title": {
      const title = draft.title.trim();
      if (!title) return "Enter a title, for example \"Scriptor weekly sync\".";
      if (title.length > TITLE_MAX) return `Keep the title under ${TITLE_MAX} characters.`;
      return undefined;
    }
    case "projectId":
      return rules.projectRequired && !draft.projectId ? "Choose the project this meeting is for." : undefined;
    case "date":
      return draft.date ? undefined : "Choose a date.";
    case "startTime": {
      if (!draft.startTime) return "Choose a start time.";
      const start = dhakaInputToIso(draft.date, draft.startTime);
      if (!start) return draft.date ? "Choose a start time." : undefined;
      if (draft.startTime >= "23:59") return "Choose a start time before 11:59 PM.";
      const unchanged = rules.originalStart !== undefined && start === rules.originalStart;
      if (!unchanged && Date.parse(start) < new Date(rules.now).getTime()) return "Choose a start time later than now.";
      return undefined;
    }
    case "endTime": {
      // The form asks for a length; the end is the start plus it.
      if (!draft.startTime) return undefined;
      if (!draft.endTime) return "Choose a shorter length. The meeting must end by midnight.";
      const minutes = minutesBetween(draft.startTime, draft.endTime);
      if (minutes === null) return undefined;
      if (minutes <= 0) return "Choose how long the meeting lasts.";
      if (minutes > 12 * 60) return "Keep a meeting under 12 hours.";
      return undefined;
    }
    case "link":
      if (draft.kind !== "online") return undefined;
      return HTTPS.test(draft.link.trim()) || roomIdFromLink(draft.link.trim()) ? undefined : "Paste the meeting link, starting with https://.";
    case "place":
      if (draft.kind !== "in-person") return undefined;
      return draft.place.trim() ? undefined : "Enter the room or address, for example \"Lab meeting room\".";
    case "inviteeIds":
      return draft.inviteeIds.length > 0 ? undefined : "Invite at least one person.";
    case "agenda":
      return draft.agenda.length > AGENDA_LIMIT ? `Keep the agenda under ${AGENDA_LIMIT.toLocaleString("en-GB")} characters.` : undefined;
    case "repeatEnds":
      return rules.repeatEditable === false ? undefined : repeatEndProblem(draft.repeat);
    case "repeatEvery":
    case "repeatUntil":
    case "repeatCount":
      return rules.repeatEditable === false ? undefined : validateRepeatField(field, draft.repeat, draft.date);
  }
}

const FIELDS: DraftField[] = [
  "title",
  "projectId",
  "date",
  "startTime",
  "endTime",
  "repeatEvery",
  "repeatEnds",
  "repeatUntil",
  "repeatCount",
  "link",
  "place",
  "inviteeIds",
  "agenda",
];

/** Every field's problem. Empty when the draft can be sent. */
export function validateDraft(draft: MeetingDraft, rules: DraftRules): DraftErrors {
  const errors: DraftErrors = {};
  for (const field of FIELDS) {
    const message = validateField(field, draft, rules);
    if (message) errors[field] = message;
  }
  return errors;
}

/**
 * The API input for a valid draft. `withRepeat` sends the repeat rule (null
 * when it does not repeat); leave it off for "This meeting" edits of a series.
 */
export function draftToInput(draft: MeetingDraft, withRepeat = true): MeetingInput {
  const times = draftTimes(draft);
  if (!times) throw new Error("The draft has no valid times");
  const online = draft.kind === "online";
  return {
    title: draft.title.trim(),
    start: times.start,
    end: times.end,
    kind: draft.kind,
    link: online ? draft.link.trim() : undefined,
    place: online ? undefined : draft.place.trim(),
    projectId: draft.projectId || undefined,
    inviteeIds: draft.inviteeIds,
    agenda: draft.agenda.trim(),
    postToChannel: Boolean(draft.projectId) && draft.postToChannel,
    ...(withRepeat ? { recurrence: repeatDraftToRule(draft.repeat) } : {}),
  };
}

/** Maps the API's `details.fields` (MeetingInput names) onto form fields. */
export function apiFieldErrors(fields: Record<string, string> | undefined): DraftErrors {
  if (!fields) return {};
  const map: Record<string, DraftField> = {
    title: "title",
    start: "startTime",
    end: "endTime",
    link: "link",
    place: "place",
    projectId: "projectId",
    inviteeIds: "inviteeIds",
    agenda: "agenda",
    recurrence: "repeatEnds",
  };
  const out: DraftErrors = {};
  for (const [key, message] of Object.entries(fields)) {
    const field = map[key];
    if (field) out[field] = message;
  }
  return out;
}
