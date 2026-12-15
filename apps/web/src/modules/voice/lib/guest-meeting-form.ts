import type { GuestAccessMode, GuestMeeting } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import type { GuestMeetingInput } from "@big-brain/api-client/modules/guest-meetings";
import { dhakaInputToIso } from "@/modules/meetings/lib/time";

/*
 * The "New guest meeting" form (decision 0021): what it asks, how it checks the answers and what it sends,
 * and the invite text a host copies. Times are typed in Dhaka time.
 */

export const GUEST_PEOPLE_OPTIONS = [10, 25, 50, 100] as const;

export interface GuestMeetingDraft {
  title: string;
  /** Whether the meeting has a start and an end time at all. */
  timed: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  hasPassword: boolean;
  password: string;
  /** True: anyone with the link joins. False: guests wait for the host. */
  anyone: boolean;
  guestChat: boolean;
  joinMuted: boolean;
  maxPeople: number;
}

export type GuestDraftErrors = Partial<Record<"title" | "startDate" | "startTime" | "endDate" | "endTime" | "password", string>>;

const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** A password a host can read out: lowercase letters and digits without look-alikes, in two groups ("kd4m-9xqe"). */
export function generatePassword(random: (max: number) => number = (max) => crypto.getRandomValues(new Uint32Array(1))[0]! % max): string {
  const pick = () => PASSWORD_ALPHABET[random(PASSWORD_ALPHABET.length)];
  return `${Array.from({ length: 4 }, pick).join("")}-${Array.from({ length: 4 }, pick).join("")}`;
}

export function emptyDraft(password = generatePassword()): GuestMeetingDraft {
  return { title: "", timed: false, startDate: "", startTime: "", endDate: "", endTime: "", hasPassword: true, password, anyone: true, guestChat: true, joinMuted: false, maxPeople: 10 };
}

/** Problems with the draft, each saying how to fix it. Empty when it can be sent. */
export function draftErrors(draft: GuestMeetingDraft, now = Date.now()): GuestDraftErrors {
  const errors: GuestDraftErrors = {};
  if (!draft.title.trim()) errors.title = "Give the meeting a title guests will recognise.";
  else if (draft.title.trim().length > 120) errors.title = "Use 120 characters or fewer.";
  if (draft.hasPassword) {
    if (draft.password.length < 4) errors.password = "Use at least 4 characters, or turn the password off.";
    else if (draft.password.length > 64) errors.password = "Use 64 characters or fewer.";
  }
  if (draft.timed) {
    const start = draft.startDate && draft.startTime ? dhakaInputToIso(draft.startDate, draft.startTime) : null;
    const end = draft.endDate && draft.endTime ? dhakaInputToIso(draft.endDate, draft.endTime) : null;
    if (!draft.startDate) errors.startDate = "Choose the start date.";
    else if (!start && draft.startTime) errors.startDate = "That date is not valid.";
    if (!draft.startTime) errors.startTime = "Choose the start time.";
    if (!draft.endDate) errors.endDate = "Choose the end date.";
    if (!draft.endTime) errors.endTime = "Choose the end time.";
    if (end && Date.parse(end) <= now) errors.endTime = "The end time has already passed. Choose a later one.";
    else if (start && end && Date.parse(end) <= Date.parse(start)) errors.endTime = "The end must be after the start.";
  }
  return errors;
}

/** The request body for a valid draft. */
export function draftToInput(draft: GuestMeetingDraft): GuestMeetingInput {
  const accessMode: GuestAccessMode = draft.anyone ? "anyone" : "approval";
  const start = draft.timed ? dhakaInputToIso(draft.startDate, draft.startTime) : null;
  const end = draft.timed ? dhakaInputToIso(draft.endDate, draft.endTime) : null;
  return {
    title: draft.title.trim(),
    startsAt: start ? Date.parse(start) : null,
    endsAt: end ? Date.parse(end) : null,
    password: draft.hasPassword ? draft.password : null,
    accessMode,
    maxPeople: draft.maxPeople,
    guestChat: draft.guestChat,
    joinMuted: draft.joinMuted,
  };
}

/** The absolute link: the API sends a path in the mock and the full address from the server. */
export function absoluteLink(joinUrl: string, origin: string): string {
  return /^https?:\/\//.test(joinUrl) ? joinUrl : `${origin}${joinUrl}`;
}

/** The message a host pastes into email or chat. The password is on its own line so it can be left out. */
export function inviteText(meeting: Pick<GuestMeeting, "title" | "hostName" | "startsAt" | "endsAt" | "password" | "accessMode">, link: string): string {
  const lines = [`${meeting.hostName} invited you to "${meeting.title}".`, ""];
  if (meeting.startsAt) lines.push(`Starts: ${formatDateTime(meeting.startsAt)}`);
  if (meeting.endsAt) lines.push(`Ends: ${formatDateTime(meeting.endsAt)}`);
  lines.push(`Join: ${link}`);
  if (meeting.password) lines.push(`Password: ${meeting.password}`);
  if (meeting.accessMode === "approval") lines.push("The host will let you in when you ask to join.");
  return lines.join("\n");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Splits pasted addresses (commas, semicolons, spaces, new lines), lowercases, drops repeats, and reports the ones that are not emails. */
export function parseEmails(text: string): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const item = raw.trim().toLowerCase();
    if (!item) continue;
    const list = EMAIL.test(item) ? valid : invalid;
    if (!list.includes(item)) list.push(item);
  }
  return { valid, invalid };
}

/** Why a new password is not acceptable, or undefined. */
export function passwordError(password: string): string | undefined {
  if (password.length < 4) return "Use at least 4 characters.";
  if (password.length > 64) return "Use 64 characters or fewer.";
  return undefined;
}
