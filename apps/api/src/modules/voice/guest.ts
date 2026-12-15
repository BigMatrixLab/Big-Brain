import { schema, type Db } from "@big-brain/db";
import type { GuestMeetingState } from "@big-brain/types";
import { and, eq, isNull } from "drizzle-orm";
import { hmacSign, hmacVerify, randomToken } from "../../lib/crypto";
import { newId } from "../../lib/ids";
import type { RoomAccess } from "./access";

/*
 * Guest meetings (decision 0021). Guests are people outside Big Brain who joined a meeting with its link.
 * They have no account and no row anywhere: a signed token names the guest, the meeting and whether the host
 * let them in. The token opens one room and nothing else.
 */

export const GUEST_ROOM_PREFIX = "gmt_";
export const GUEST_ID_PREFIX = "gst_";
/** A guest's token lasts this long; the meeting's own end time is checked on every call too. */
export const GUEST_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
/** Guests (and staff other than the host) may enter this long before a start time. */
export const EARLY_OPEN_MS = 10 * 60 * 1000;
/** The room warns everyone this long before the end time. */
export const ENDING_WARNING_MS = 5 * 60 * 1000;

export type MeetingRow = typeof schema.guestMeetings.$inferSelect;

export function isGuestRoom(roomId: string): boolean {
  return roomId.startsWith(GUEST_ROOM_PREFIX);
}

export function isGuestId(userId: string): boolean {
  return userId.startsWith(GUEST_ID_PREFIX);
}

export function newMeetingId(): string {
  return newId("gmt");
}

export function newGuestId(): string {
  return newId("gst");
}

/** 24 random bytes, about 192 bits, in the link. */
export function newMeetingCode(): string {
  return randomToken(24);
}

export function meetingState(row: Pick<MeetingRow, "startsAt" | "endsAt" | "endedAt">, now = Date.now()): GuestMeetingState {
  if (row.endedAt !== null || (row.endsAt !== null && row.endsAt <= now)) return "ended";
  if (row.startsAt !== null && row.startsAt > now) return "upcoming";
  return "live";
}

/** Whether people other than the host may enter now: live, or within the early window before the start. */
export function openForOthers(row: Pick<MeetingRow, "startsAt" | "endsAt" | "endedAt">, now = Date.now()): boolean {
  const state = meetingState(row, now);
  if (state === "ended") return false;
  if (state === "live") return true;
  return row.startsAt !== null && row.startsAt - EARLY_OPEN_MS <= now;
}

export async function meetingById(db: Db, id: string): Promise<MeetingRow | undefined> {
  return db.select().from(schema.guestMeetings).where(and(eq(schema.guestMeetings.id, id), isNull(schema.guestMeetings.deletedAt))).get();
}

export async function meetingByCode(db: Db, code: string): Promise<MeetingRow | undefined> {
  return db.select().from(schema.guestMeetings).where(and(eq(schema.guestMeetings.code, code), isNull(schema.guestMeetings.deletedAt))).get();
}

/** The room a meeting runs in, and what the viewer may do there. */
export function describeGuestRoom(row: MeetingRow, who: { host: boolean; moderator: boolean }, now = Date.now()): RoomAccess {
  const state = meetingState(row, now);
  const open = who.host || who.moderator || openForOthers(row, now);
  const problem = state === "ended" ? "This meeting has ended." : open ? null : "This meeting has not opened yet.";
  return {
    meta: { roomId: row.id, kind: "guest", name: row.title, mode: "voice", conversationId: null, projectId: null, endsAt: row.endsAt, guestChat: row.guestChat, hostId: row.hostId },
    enabled: true,
    canUse: true,
    joinProblem: problem,
    canManage: who.host || who.moderator,
    canModerate: who.host || who.moderator,
    canInvite: false,
  };
}

// ---------- Guest tokens ----------

export interface GuestClaims {
  /** Meeting id. */
  m: string;
  /** Guest id. */
  g: string;
  /** Display name. */
  n: string;
  /** Admitted: 1 when the host let them in (or the meeting needs no approval). */
  a: 0 | 1;
  /** Expires, Unix ms. */
  e: number;
}

function toBase64Url(text: string): string {
  let binary = "";
  for (const b of new TextEncoder().encode(text)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  return new TextDecoder().decode(Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0)));
}

export async function signGuestToken(secret: string, claims: Omit<GuestClaims, "e">, now = Date.now()): Promise<string> {
  const body = toBase64Url(JSON.stringify({ ...claims, e: now + GUEST_TOKEN_TTL_MS } satisfies GuestClaims));
  return `${body}.${await hmacSign(secret, `guest-token:${body}`)}`;
}

/** The token's claims when the signature holds and it has not expired; null otherwise. */
export async function verifyGuestToken(secret: string, token: string | undefined | null, now = Date.now()): Promise<GuestClaims | null> {
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  if (!(await hmacVerify(secret, `guest-token:${body}`, signature))) return null;
  try {
    const claims = JSON.parse(fromBase64Url(body)) as GuestClaims;
    if (typeof claims.m !== "string" || typeof claims.g !== "string" || typeof claims.n !== "string" || typeof claims.e !== "number") return null;
    if (claims.e < now) return null;
    return { m: claims.m, g: claims.g, n: claims.n, a: claims.a === 1 ? 1 : 0, e: claims.e };
  } catch {
    return null;
  }
}
