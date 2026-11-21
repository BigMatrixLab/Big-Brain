import { schema, type Db } from "@big-brain/db";
import type { VoiceRoomKind } from "@big-brain/types";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv, Env } from "../../env";
import { conflict, forbidden, notFound } from "../../common/errors";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import type { RoomMeta } from "../../durable/voice-room";
import { canRead, postRestrictionFor, type ConversationRow, type MemberRow } from "../chat/access";

/*
 * Who may use a voice room (plan, section 3; docs/09-security):
 *  - channel and DM rooms: anyone who can read and post in the conversation.
 *    Superadmins get nothing extra in private channels and DMs (chat's rule).
 *  - lounges: every active person.
 *  - switching a room on or off and its mode: Admins and Superadmins (not DMs).
 *  - moderating: Admins and Superadmins, plus project leads in their project's room.
 * Project and DM rooms are on by default; company and private channel rooms are
 * off until an Admin switches them on.
 */

export const LOUNGE_PREFIX = "lng_";

export interface RoomAccess {
  meta: RoomMeta;
  enabled: boolean;
  /** Read and post rights (the room may still be switched off). */
  canUse: boolean;
  /** Why the viewer cannot join, in one sentence; null when they can. */
  joinProblem: string | null;
  canManage: boolean;
  canModerate: boolean;
}

type SettingsRow = typeof schema.voiceRooms.$inferSelect;

export function defaultEnabled(conv: Pick<ConversationRow, "kind">): boolean {
  return conv.kind === "project" || conv.kind === "dm";
}

export function roomKindOf(conv: Pick<ConversationRow, "kind">): VoiceRoomKind {
  return conv.kind === "dm" ? "dm" : "channel";
}

export function roomStub(env: Env, roomId: string) {
  return env.VOICE_ROOMS.get(env.VOICE_ROOMS.idFromName(roomId));
}

export function directoryStub(env: Env) {
  return env.VOICE_DIRECTORY.get(env.VOICE_DIRECTORY.idFromName("main"));
}

export function lineStub(env: Env, userId: string) {
  return env.VOICE_LINES.get(env.VOICE_LINES.idFromName(userId));
}

/** Room settings rows, by room id. One query. */
export async function loadSettings(db: Db, roomIds: string[]): Promise<Map<string, SettingsRow>> {
  if (roomIds.length === 0) return new Map();
  const rows = await db
    .select()
    .from(schema.voiceRooms)
    .where(and(inArray(schema.voiceRooms.id, roomIds), isNull(schema.voiceRooms.deletedAt)))
    .all();
  return new Map(rows.map((r) => [r.id, r]));
}

/** The projects the viewer leads, among these. One query. */
export async function ledProjects(db: Db, viewerId: string, projectIds: string[]): Promise<Set<string>> {
  if (projectIds.length === 0) return new Set();
  const rows = await db
    .select({ projectId: schema.projectMembers.projectId })
    .from(schema.projectMembers)
    .where(
      and(
        eq(schema.projectMembers.userId, viewerId),
        eq(schema.projectMembers.projectRole, "lead"),
        isNull(schema.projectMembers.removedAt),
        inArray(schema.projectMembers.projectId, projectIds),
      ),
    )
    .all();
  return new Set(rows.map((r) => r.projectId));
}

/** A DM room's name: the other people's first names. One query. */
async function dmName(db: Db, conversationId: string, viewerId: string): Promise<string> {
  const rows = await db
    .select({ name: schema.users.name })
    .from(schema.conversationMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.conversationMembers.userId))
    .where(and(eq(schema.conversationMembers.conversationId, conversationId), isNull(schema.conversationMembers.leftAt)))
    .all();
  const others = rows.filter((r) => r.name).map((r) => r.name);
  const me = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, viewerId)).get();
  const names = others.filter((n) => n !== me?.name);
  return names.length > 0 ? names.join(", ") : "Call";
}

export function describeConversationRoom(
  conv: ConversationRow,
  member: MemberRow | null,
  viewer: Viewer,
  settings: SettingsRow | undefined,
  leads: Set<string>,
  name: string,
): RoomAccess {
  const kind = roomKindOf(conv);
  const enabled = settings ? settings.enabled : defaultEnabled(conv);
  const canUse = viewer.status === "active" && canRead(conv, member, viewer) && postRestrictionFor(conv, viewer) === null;
  const canManage = kind === "channel" && isAdmin(viewer) && canRead(conv, member, viewer);
  const canModerate = kind === "channel" && canRead(conv, member, viewer) && (isAdmin(viewer) || (!!conv.projectId && leads.has(conv.projectId)));
  let joinProblem: string | null = null;
  if (!canUse) joinProblem = postRestrictionFor(conv, viewer) ?? "You are not a member of this conversation.";
  else if (!enabled) joinProblem = "The voice room in this channel is off. An Admin can switch it on.";
  return {
    meta: { roomId: conv.id, kind, name, mode: settings?.mode ?? "voice", conversationId: conv.id, projectId: conv.projectId },
    enabled,
    canUse,
    joinProblem,
    canManage,
    canModerate,
  };
}

export function describeLounge(row: SettingsRow, viewer: Viewer): RoomAccess {
  const canUse = viewer.status === "active";
  return {
    meta: { roomId: row.id, kind: "lounge", name: row.name ?? "Lounge", mode: row.mode, conversationId: null, projectId: null },
    enabled: row.enabled,
    canUse,
    joinProblem: !canUse ? "Your account is not active." : row.enabled ? null : "This lounge is switched off.",
    canManage: isAdmin(viewer),
    canModerate: isAdmin(viewer),
  };
}

/**
 * Loads a room and the viewer's rights. not_found for an unknown room, forbidden for
 * someone who cannot read its conversation (Superadmins included for private rooms and DMs).
 */
export async function requireRoom(c: Context<AppEnv>, viewer: Viewer, roomId: string): Promise<RoomAccess> {
  const db = c.var.db;
  if (roomId.startsWith(LOUNGE_PREFIX)) {
    const row = (await loadSettings(db, [roomId])).get(roomId);
    if (!row || row.kind !== "lounge") notFound("That voice room");
    return describeLounge(row, viewer);
  }
  const conv = await db.select().from(schema.conversations).where(eq(schema.conversations.id, roomId)).get();
  if (!conv) notFound("That voice room");
  const member = (await db
    .select()
    .from(schema.conversationMembers)
    .where(and(eq(schema.conversationMembers.conversationId, roomId), eq(schema.conversationMembers.userId, viewer.id), isNull(schema.conversationMembers.leftAt)))
    .get()) ?? null;
  if (!canRead(conv, member, viewer)) forbidden("You are not a member of this conversation.");
  const settings = (await loadSettings(db, [roomId])).get(roomId);
  const leads = conv.projectId ? await ledProjects(db, viewer.id, [conv.projectId]) : new Set<string>();
  const name = conv.kind === "dm" ? await dmName(db, conv.id, viewer.id) : conv.name;
  return describeConversationRoom(conv, member, viewer, settings, leads, name);
}

/** Throws unless the viewer may join now. */
export function assertCanJoin(access: RoomAccess): void {
  if (!access.joinProblem) return;
  if (access.canUse) conflict(access.joinProblem);
  forbidden(access.joinProblem);
}
