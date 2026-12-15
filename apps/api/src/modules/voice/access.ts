import { schema, type Db } from "@big-brain/db";
import type { VoiceRoomKind } from "@big-brain/types";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv, Env } from "../../env";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { isAdmin, isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import type { RoomMeta } from "../../durable/voice-room";
import { canRead, postRestrictionFor, type ConversationRow, type MemberRow } from "../chat/access";

/*
 * Who may use a voice room (plan, section 3; docs/09-security):
 *  - voice channels (stored kind "lounge", id "lng_..."), made by Admins: a
 *    project's channel is for its members plus Admins and Superadmins (like the
 *    project's text channel); one without a project is for every active person in
 *    its entity (entity_scope), or everyone when the scope is null. Admins and
 *    Superadmins see them all.
 *  - DM and group DM rooms: anyone who can read and post in the DM. Superadmins
 *    get nothing extra (chat's rule).
 *  - text channel rooms ("channel") are huddles: an ad hoc room with the channel's id, always on, for the people who can
 *    read and post in the channel (private channels: members only, Superadmins get nothing extra). It exists while someone
 *    is in it and ends when the last person leaves. No settings, no moderation.
 *  - an Admin can make a voice channel invite only (just the people on its allow list, plus Admins and
 *    Superadmins) and block people from it whatever its audience (voice_room_people). Superadmins cannot be
 *    blocked.
 *  - a voice channel's switch, mode, name, position and access: Admins and Superadmins.
 *  - moderating (mute, disconnect, stop a screen share, move): Admins and Superadmins, plus a project's leads in its
 *    voice channel. In a DM call: Superadmins who are in the DM (no move).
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
  /** A project's Lead or Overseer (or an Admin) may invite any active person into its channel meeting. */
  canInvite: boolean;
}

export type SettingsRow = typeof schema.voiceRooms.$inferSelect;
type ProjectRole = (typeof schema.projectMembers.$inferSelect)["projectRole"];

/** What voice channel rules need to know about the viewer. */
export interface ChannelViewer {
  viewer: Viewer;
  /** The viewer's current projects and their role in each. */
  projects: Map<string, ProjectRole>;
  /** The viewer's entities ("solutions", "lab"). Left empty for Admins, who see everything. */
  entities: Set<string>;
  /** The viewer's own rule in each meeting room that has one: on its allow list, or blocked. */
  rules: Map<string, "allow" | "block">;
}

export function defaultEnabled(_conv: Pick<ConversationRow, "kind">): boolean {
  return true;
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

/**
 * Tells every open chat sidebar that the voice channel list changed, so it reloads in place at once. Call after the
 * write commits. One subrequest, after the response; a failure only means the sidebars catch up on their next check.
 */
export function announceVoiceChannels(c: Context<AppEnv>): void {
  c.executionCtx.waitUntil(directoryStub(c.env).channelsChanged().catch(() => undefined));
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

/**
 * The viewer's projects and entities, for voice channels. At most two queries:
 * project memberships (all, or only these ids; none for an empty list) and entities when asked.
 */
export async function loadChannelViewer(db: Db, viewer: Viewer, need: { projectIds?: string[]; entities: boolean; roomIds?: string[] }): Promise<ChannelViewer> {
  const projects = new Map<string, ProjectRole>();
  if (need.projectIds === undefined || need.projectIds.length > 0) {
    const rows = await db
      .select({ projectId: schema.projectMembers.projectId, role: schema.projectMembers.projectRole })
      .from(schema.projectMembers)
      .where(
        and(
          eq(schema.projectMembers.userId, viewer.id),
          isNull(schema.projectMembers.removedAt),
          need.projectIds ? inArray(schema.projectMembers.projectId, need.projectIds) : undefined,
        ),
      )
      .all();
    for (const r of rows) projects.set(r.projectId, r.role);
  }
  const entities = new Set<string>();
  if (need.entities && !isAdmin(viewer)) {
    const rows = await db.select({ entityId: schema.userEntities.entityId }).from(schema.userEntities).where(eq(schema.userEntities.userId, viewer.id)).all();
    for (const r of rows) entities.add(r.entityId);
  }
  // The viewer's own allow and block rules (all rooms, or only these): one query.
  const rules = new Map<string, "allow" | "block">();
  if (need.roomIds === undefined || need.roomIds.length > 0) {
    const rows = await db
      .select({ roomId: schema.voiceRoomPeople.roomId, rule: schema.voiceRoomPeople.rule })
      .from(schema.voiceRoomPeople)
      .where(and(eq(schema.voiceRoomPeople.userId, viewer.id), need.roomIds ? inArray(schema.voiceRoomPeople.roomId, need.roomIds) : undefined))
      .all();
    for (const r of rows) rules.set(r.roomId, r.rule);
  }
  return { viewer, projects, entities, rules };
}

/** Whether the viewer may see and use a voice channel (it may still be switched off). */
export function canSeeChannel(row: Pick<SettingsRow, "id" | "projectId" | "entityScope" | "inviteOnly">, cv: ChannelViewer): boolean {
  const rule = cv.rules.get(row.id);
  // Blocked: kept out whatever the audience. Nobody can block a Superadmin.
  if (rule === "block" && !isSuperadmin(cv.viewer)) return false;
  if (isAdmin(cv.viewer)) return true;
  if (row.inviteOnly) return rule === "allow";
  if (row.projectId) return cv.projects.has(row.projectId);
  if (row.entityScope) return cv.entities.has(row.entityScope);
  return true;
}

/** Why someone may not use a meeting room, in one sentence. */
function roomRefusal(row: Pick<SettingsRow, "id" | "projectId" | "inviteOnly">, cv: ChannelViewer): string {
  if (cv.rules.get(row.id) === "block") return "You cannot join this meeting room.";
  if (row.inviteOnly) return "This meeting room is only for the people an Admin chose.";
  return row.projectId ? "This voice channel is for the project's members." : "This voice channel is for people in another entity.";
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

/** A DM room, or a text channel's huddle. */
export function describeConversationRoom(
  conv: ConversationRow,
  member: MemberRow | null,
  viewer: Viewer,
  settings: SettingsRow | undefined,
  name: string,
  extra: { invited?: boolean; leads?: boolean } = {},
): RoomAccess {
  const kind = roomKindOf(conv);
  // A person a project's lead invited into the running meeting may use this room only; the channel itself stays closed to them.
  const canUse = viewer.status === "active" && (canRead(conv, member, viewer) || extra.invited === true) && postRestrictionFor(conv, viewer) === null;
  // A huddle is always available; only a DM's call can be switched off.
  const enabled = kind === "dm" ? (settings ? settings.enabled : defaultEnabled(conv)) : true;
  let joinProblem: string | null = null;
  if (!canUse) joinProblem = postRestrictionFor(conv, viewer) ?? "You are not a member of this conversation.";
  else if (!enabled) joinProblem = "Calls are off in this conversation.";
  return {
    meta: { roomId: conv.id, kind, name, mode: settings?.mode ?? "voice", conversationId: conv.id, projectId: conv.projectId },
    enabled,
    canUse,
    joinProblem,
    canManage: false,
    // A Superadmin in a DM call (they must be a member of the DM to be in it) can mute, disconnect and stop shares.
    canModerate: kind === "dm" && canUse && isSuperadmin(viewer),
    canInvite: conv.kind === "project" && canUse && (isAdmin(viewer) || extra.leads === true),
  };
}

/** A voice channel's rights for the viewer. Check canSeeChannel first. */
export function describeVoiceChannel(row: SettingsRow, cv: ChannelViewer): RoomAccess {
  const viewer = cv.viewer;
  const canUse = viewer.status === "active" && canSeeChannel(row, cv);
  const leads = !!row.projectId && cv.projects.get(row.projectId) === "lead";
  return {
    meta: { roomId: row.id, kind: "lounge", name: row.name ?? "Voice channel", mode: row.mode, conversationId: null, projectId: row.projectId },
    enabled: row.enabled,
    canUse,
    joinProblem: !canUse ? "You cannot use this voice channel." : row.enabled ? null : "This voice channel is switched off. An Admin can switch it on.",
    canManage: isAdmin(viewer),
    canModerate: isAdmin(viewer) || leads,
    canInvite: false,
  };
}

/**
 * Loads a room and the viewer's rights. not_found for an unknown room, forbidden for
 * someone who cannot use the voice channel or read the DM (Superadmins included for DMs).
 */
export async function requireRoom(c: Context<AppEnv>, viewer: Viewer, roomId: string): Promise<RoomAccess> {
  const db = c.var.db;
  if (roomId.startsWith(LOUNGE_PREFIX)) {
    const row = (await loadSettings(db, [roomId])).get(roomId);
    if (!row || row.kind !== "lounge") notFound("That voice channel");
    const cv = await loadChannelViewer(db, viewer, { projectIds: row.projectId ? [row.projectId] : [], entities: !!row.entityScope, roomIds: [row.id] });
    if (!canSeeChannel(row, cv)) forbidden(roomRefusal(row, cv));
    return describeVoiceChannel(row, cv);
  }
  const conv = await db.select().from(schema.conversations).where(eq(schema.conversations.id, roomId)).get();
  if (!conv || conv.deletedAt) notFound("That voice room");
  const member = (await db
    .select()
    .from(schema.conversationMembers)
    .where(and(eq(schema.conversationMembers.conversationId, roomId), eq(schema.conversationMembers.userId, viewer.id), isNull(schema.conversationMembers.leftAt)))
    .get()) ?? null;
  // A project's meeting is for its members and Admins. A Lead or Overseer can invite someone else for the running meeting.
  const extra: { invited?: boolean; leads?: boolean } = {};
  if (conv.kind === "project" && conv.projectId) {
    if (member === null && !isAdmin(viewer)) {
      const rule = await db
        .select({ rule: schema.voiceRoomPeople.rule })
        .from(schema.voiceRoomPeople)
        .where(and(eq(schema.voiceRoomPeople.roomId, conv.id), eq(schema.voiceRoomPeople.userId, viewer.id)))
        .get();
      extra.invited = rule?.rule === "allow";
    } else if (!isAdmin(viewer)) {
      const role = await db
        .select({ role: schema.projectMembers.projectRole })
        .from(schema.projectMembers)
        .where(and(eq(schema.projectMembers.projectId, conv.projectId), eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt)))
        .get();
      extra.leads = role?.role === "lead" || role?.role === "overseer";
    }
  }
  if (!canRead(conv, member, viewer) && !extra.invited) forbidden("You are not a member of this conversation.");
  const settings = (await loadSettings(db, [roomId])).get(roomId);
  const name = conv.kind === "dm" ? await dmName(db, conv.id, viewer.id) : conv.name;
  return describeConversationRoom(conv, member, viewer, settings, name, extra);
}

/** Throws unless the viewer may join now. */
export function assertCanJoin(access: RoomAccess): void {
  if (!access.joinProblem) return;
  if (access.canUse) conflict(access.joinProblem);
  forbidden(access.joinProblem);
}
