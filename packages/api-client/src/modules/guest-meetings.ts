import type { GuestAccessMode, GuestControlInput, GuestUsage, GuestJoinResult, GuestMeeting, GuestMeetingInfo, GuestWaiting } from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { mockGuestMeetings } from "./guest-meetings-mock";

/*
 * Guest meetings (docs/07-api, "Guest meetings"; decision 0021). `info` and `join` are public: no sign-in, used by the
 * /join page. The rest are for staff: the host and Superadmins manage a meeting. Joining the room itself uses the
 * voice calls, with the guest token set by setGuestToken.
 */

export interface GuestMeetingInput {
  title: string;
  startsAt?: number | null;
  endsAt?: number | null;
  /** Null or omitted: no password. */
  password?: string | null;
  accessMode: GuestAccessMode;
  maxPeople: number;
  guestChat: boolean;
  joinMuted: boolean;
}

export interface GuestJoinRequest {
  code: string;
  name: string;
  password?: string;
  /** From an earlier answer: asks again (a reload, or polling while waiting) and keeps the guest's place. */
  guestToken?: string;
  /** Cloudflare Turnstile's answer, when the page showed the check. */
  turnstileToken?: string;
}

export interface GuestMeetingsApi {
  info(code: string): Promise<GuestMeetingInfo>;
  join(input: GuestJoinRequest): Promise<GuestJoinResult>;
  create(input: GuestMeetingInput): Promise<GuestMeeting>;
  /** The viewer's meetings (all meetings for a Superadmin). Ended ones stay for a day. */
  list(): Promise<GuestMeeting[]>;
  get(id: string): Promise<GuestMeeting>;
  /** A new password (or null for none) and/or a new link; the old link stops working. */
  update(id: string, input: { password?: string | null; regenerateLink?: boolean }): Promise<GuestMeeting>;
  /** Emails the link to up to 20 people. Returns how many were queued. */
  invite(id: string, input: { emails: string[]; includePassword: boolean; note?: string }): Promise<number>;
  /** Superadmins: this month's guest meeting totals. */
  usage(): Promise<GuestUsage>;
  end(id: string): Promise<void>;
  /** Removes it from the list (host or Superadmin). A running meeting is ended for everyone first. */
  remove(id: string): Promise<void>;
  /** Host controls: mute all, lock, switches, spotlight, co-hosts, block, admit all. The room enforces them. */
  control(id: string, input: GuestControlInput): Promise<void>;
  waiting(id: string): Promise<GuestWaiting[]>;
  decide(id: string, guestId: string, decision: "admit" | "deny"): Promise<GuestWaiting[]>;
}

export function httpGuestMeetingsApi(http: Http): GuestMeetingsApi {
  return {
    info: (code) => http.get<GuestMeetingInfo>(`/v1/guest-meetings/info${qs({ code })}`),
    join: (input) => http.post<GuestJoinResult>("/v1/guest-meetings/join", input),
    create: (input) => http.post<GuestMeeting>("/v1/guest-meetings", input),
    list: async () => (await http.get<{ items: GuestMeeting[] }>("/v1/guest-meetings")).items,
    update: (id, input) => http.patch<GuestMeeting>(`/v1/guest-meetings/${encodeURIComponent(id)}`, input),
    invite: async (id, input) => (await http.post<{ sent: number }>(`/v1/guest-meetings/${encodeURIComponent(id)}/invite`, input)).sent,
    usage: () => http.get<GuestUsage>("/v1/guest-meetings/usage"),
    get: (id) => http.get<GuestMeeting>(`/v1/guest-meetings/${encodeURIComponent(id)}`),
    control: async (id, input) => {
      await http.post(`/v1/guest-meetings/${encodeURIComponent(id)}/controls`, input);
    },
    remove: async (id) => {
      await http.delete(`/v1/guest-meetings/${encodeURIComponent(id)}`);
    },
    end: async (id) => {
      await http.post(`/v1/guest-meetings/${encodeURIComponent(id)}/end`);
    },
    waiting: async (id) => (await http.get<{ items: GuestWaiting[] }>(`/v1/guest-meetings/${encodeURIComponent(id)}/waiting`)).items,
    decide: async (id, guestId, decision) => (await http.post<{ items: GuestWaiting[] }>(`/v1/guest-meetings/${encodeURIComponent(id)}/waiting`, { guestId, decision })).items,
  };
}

export const mockGuestMeetingsApi = mockGuestMeetings;
