import type { GuestUsage, GuestJoinResult, GuestMeeting, GuestMeetingInfo, GuestWaiting } from "@big-brain/types";
import { ApiError } from "../errors";
import { getGuestToken } from "../http";
import { conflict, mockRead, mockWrite, notFound, viewer } from "../mock/transport";
import type { GuestMeetingsApi } from "./guest-meetings";

/*
 * Mock guest meetings: in memory, with the same rules as apps/api (password, waiting room, end time). The "guest" a
 * join page becomes is remembered here so the mock voice room can show them by name.
 */

interface MockMeeting {
  meeting: GuestMeeting;
  code: string;
  waiting: GuestWaiting[];
  admitted: Set<string>;
  denied: Set<string>;
}

const meetings = new Map<string, MockMeeting>();
const guestNames = new Map<string, string>();
let counter = 0;

/** A demo meeting, so /join/?c=demo-guest-meeting-code-0001 works in the mock (password "demo-1234"). */
export const DEMO_GUEST_CODE = "demo-guest-meeting-code-0001";

function seedDemo(): void {
  meetings.set("gmt_demo", {
    code: DEMO_GUEST_CODE,
    waiting: [],
    admitted: new Set(),
    denied: new Set(),
    meeting: {
      id: "gmt_demo",
      title: "Roadmap review with Acme",
      hostId: "usr_tanvir",
      hostName: "Tanvir Hasan",
      startsAt: null,
      endsAt: null,
      accessMode: "anyone",
      maxPeople: 10,
      guestChat: true,
      joinMuted: false,
      password: "demo-1234",
      joinUrl: `/join/?c=${DEMO_GUEST_CODE}`,
      state: "live",
      createdAt: new Date().toISOString(),
    },
  });
}
seedDemo();

/** Tests: back to the demo meeting only. */
export function resetMockGuestMeetings(): void {
  meetings.clear();
  guestNames.clear();
  counter = 0;
  seedDemo();
}

/** The guest the current token names, for the mock voice room. Null when signed in as staff. */
export function mockGuestIdentity(): { id: string; name: string } | null {
  const token = getGuestToken();
  if (!token?.startsWith("mock-guest:")) return null;
  const id = token.slice("mock-guest:".length);
  return { id, name: guestNames.get(id) ?? "Guest" };
}

export function mockGuestName(id: string): string | undefined {
  return guestNames.get(id);
}

/** A mock guest meeting by room id, for the mock voice room. */
export function mockMeetingRoom(id: string): GuestMeeting | undefined {
  return meetings.get(id)?.meeting;
}

function stateOf(m: GuestMeeting, now = Date.now()): GuestMeeting["state"] {
  if (m.state === "ended") return "ended";
  if (m.endsAt && Date.parse(m.endsAt) <= now) return "ended";
  if (m.startsAt && Date.parse(m.startsAt) > now) return "upcoming";
  return "live";
}

function byCode(code: string): MockMeeting {
  for (const m of meetings.values()) if (m.code === code) return m;
  return notFound("That meeting");
}

function canManage(m: MockMeeting): void {
  const me = viewer();
  if (m.meeting.hostId !== me.id && me.level !== "superadmin") notFound("That meeting");
}

export function mockGuestMeetings(): GuestMeetingsApi {
  return {
    info: (code) =>
      mockRead(() => {
        const { meeting } = byCode(code);
        const state = stateOf(meeting);
        const early = state === "upcoming" && meeting.startsAt !== null && Date.parse(meeting.startsAt) - 10 * 60_000 > Date.now();
        return {
          id: meeting.id,
          turnstileSiteKey: null,
          title: meeting.title,
          hostName: meeting.hostName.split(" ")[0] ?? meeting.hostName,
          needsPassword: meeting.password !== null,
          accessMode: meeting.accessMode,
          startsAt: meeting.startsAt,
          endsAt: meeting.endsAt,
          state: state === "ended" ? "ended" : early ? "early" : "open",
        } satisfies GuestMeetingInfo;
      }),
    join: (input) =>
      mockWrite(() => {
        const m = byCode(input.code);
        const state = stateOf(m.meeting);
        if (state === "ended") conflict("This meeting has ended.");
        if (state === "upcoming" && m.meeting.startsAt && Date.parse(m.meeting.startsAt) - 10 * 60_000 > Date.now()) conflict("The host has not opened this meeting yet. Try again closer to the start time.");
        let id = input.guestToken?.startsWith("mock-guest:") ? input.guestToken.slice("mock-guest:".length) : null;
        if (!id) {
          if (m.meeting.password !== null && input.password !== m.meeting.password) throw new ApiError("forbidden", "That password is not right. Check it with the host.", 403);
          id = `gst_mock${++counter}`;
          guestNames.set(id, input.name.trim());
        }
        let status: GuestJoinResult["status"] = "admitted";
        if (m.meeting.accessMode === "approval") {
          if (m.admitted.has(id)) status = "admitted";
          else if (m.denied.has(id)) status = "denied";
          else {
            status = "waiting";
            if (!m.waiting.some((w) => w.guestId === id)) m.waiting.push({ guestId: id, name: guestNames.get(id) ?? input.name, at: new Date().toISOString() });
          }
        }
        return { status, guestToken: `mock-guest:${id}`, guestId: id, name: guestNames.get(id) ?? input.name, roomId: m.meeting.id, title: m.meeting.title };
      }),
    create: (input) =>
      mockWrite(() => {
        const me = viewer();
        if (me.level === "member") throw new ApiError("forbidden", "Only Admins and Superadmins can make a guest meeting.", 403);
        const id = `gmt_mock${++counter}`;
        const code = `mockcode${String(counter).padStart(8, "0")}${"x".repeat(16)}`;
        const meeting: GuestMeeting = {
          id,
          title: input.title,
          hostId: me.id,
          hostName: me.name,
          startsAt: input.startsAt ? new Date(input.startsAt).toISOString() : null,
          endsAt: input.endsAt ? new Date(input.endsAt).toISOString() : null,
          accessMode: input.accessMode,
          maxPeople: input.maxPeople,
          guestChat: input.guestChat,
          joinMuted: input.joinMuted,
          password: input.password ?? null,
          joinUrl: `/join/?c=${code}`,
          state: "live",
          createdAt: new Date().toISOString(),
        };
        meeting.state = stateOf(meeting);
        meetings.set(id, { meeting, code, waiting: [], admitted: new Set(), denied: new Set() });
        return meeting;
      }),
    list: () =>
      mockRead(() => {
        const me = viewer();
        return [...meetings.values()]
          .filter((m) => me.level === "superadmin" || m.meeting.hostId === me.id)
          .map((m) => ({ ...m.meeting, state: stateOf(m.meeting) }))
          .reverse();
      }),
    get: (id) =>
      mockRead(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
        return { ...m.meeting, state: stateOf(m.meeting) };
      }),
    // The mock room keeps no switches: the demo only shows the controls, the server enforces them.
    control: (id) =>
      mockWrite(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
      }),
    update: (id, input) =>
      mockWrite(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
        if (input.password !== undefined) m.meeting.password = input.password;
        if (input.regenerateLink) {
          m.code = `mockcode${String(++counter).padStart(8, "0")}${"y".repeat(16)}`;
          m.meeting.joinUrl = `/join/?c=${m.code}`;
        }
        return { ...m.meeting };
      }),
    invite: (id, input) =>
      mockWrite(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
        return input.emails.length;
      }),
    usage: () => mockRead(() => ({ month: "2026-12", meetings: 6, hours: 9.5, personHours: 31, estimatedGb: 40, freeGb: 1000 }) satisfies GuestUsage),
    end: (id) =>
      mockWrite(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
        if (stateOf(m.meeting) === "ended") conflict("This meeting has already ended.");
        m.meeting.state = "ended";
      }),
    remove: (id) =>
      mockWrite(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
        meetings.delete(id);
      }),
    waiting: (id) =>
      mockRead(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
        return [...m.waiting];
      }),
    decide: (id, guestId, decision) =>
      mockWrite(() => {
        const m = meetings.get(id);
        if (!m) notFound("That meeting");
        canManage(m);
        if (!m.waiting.some((w) => w.guestId === guestId)) notFound("That guest");
        m.waiting = m.waiting.filter((w) => w.guestId !== guestId);
        (decision === "admit" ? m.admitted : m.denied).add(guestId);
        return [...m.waiting];
      }),
  };
}
