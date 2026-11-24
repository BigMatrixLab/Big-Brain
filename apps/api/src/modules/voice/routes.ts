import { schema } from "@big-brain/db";
import type { VoiceJoinResult, VoiceRoomSummary, VoiceStatusInfo } from "@big-brain/types";
import { voiceJoinInput, voiceLeaveInput, voiceLoungeInput, voiceModerationInput, voiceRoomPatch, voiceRoomsQuery } from "@big-brain/validation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { forbidden, invalid, notFound } from "../../common/errors";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import { newId } from "../../lib/ids";
import { canRead } from "../chat/access";
import { LOUNGE_PREFIX, assertCanJoin, describeConversationRoom, describeLounge, ledProjects, lineStub, loadSettings, requireRoom, roomStub } from "./access";
import { callRoutes } from "./call-routes";
import { iceServers, newSession, requireVoiceConfig, voiceConfig } from "./realtime";
import { presence } from "../../durable/voice-directory";
import { summaries, toSummary, unwrap, voicePerson } from "./service";
import { signSocketToken } from "./token";
import { trackRoutes } from "./track-routes";

/** Voice routes (docs/07-api, "Voice"). Mounted under /api. */
export const routes = new Hono<AppEnv>();

export const SETUP_GUIDE = "docs/12-deployment/voice.md";

routes.get("/v1/voice", async (c) => {
  const viewer = requireViewer(c);
  const configured = voiceConfig(c.env) !== null;
  const doNotDisturb = configured ? await lineStub(c.env, viewer.id).doNotDisturb() : false;
  return c.json<VoiceStatusInfo>({ configured, setupUrl: !configured && isSuperadmin(viewer) ? SETUP_GUIDE : null, doNotDisturb });
});

/** Who is in each conversation's room, for the chat list. Rooms the viewer cannot read are left out. */
routes.get("/v1/voice/rooms", async (c) => {
  const viewer = requireViewer(c);
  const { conversationIds } = parseQuery(c, voiceRoomsQuery);
  const db = c.var.db;
  if (conversationIds.length === 0) return c.json<{ items: VoiceRoomSummary[] }>({ items: [] });
  const convs = await db.select().from(schema.conversations).where(inArray(schema.conversations.id, conversationIds)).all();
  const members = await db
    .select()
    .from(schema.conversationMembers)
    .where(and(eq(schema.conversationMembers.userId, viewer.id), isNull(schema.conversationMembers.leftAt), inArray(schema.conversationMembers.conversationId, conversationIds)))
    .all();
  const memberOf = new Map(members.map((m) => [m.conversationId, m]));
  const readable = convs.filter((conv) => canRead(conv, memberOf.get(conv.id) ?? null, viewer));
  const settings = await loadSettings(db, readable.map((r) => r.id));
  const leads = await ledProjects(db, viewer.id, readable.flatMap((r) => (r.projectId ? [r.projectId] : [])));
  // DM rooms show in the DM itself; the list names them by the DM, so the name here is not used.
  const rooms = readable.map((conv) => describeConversationRoom(conv, memberOf.get(conv.id) ?? null, viewer, settings.get(conv.id), leads, conv.kind === "dm" ? "Call" : conv.name));
  return c.json<{ items: VoiceRoomSummary[] }>({ items: await summaries(c, rooms) });
});

routes.get("/v1/voice/lounges", async (c) => {
  const viewer = requireViewer(c);
  const rows = await c.var.db
    .select()
    .from(schema.voiceRooms)
    .where(and(eq(schema.voiceRooms.kind, "lounge"), isNull(schema.voiceRooms.deletedAt)))
    .orderBy(schema.voiceRooms.name)
    .limit(40)
    .all();
  return c.json<{ items: VoiceRoomSummary[] }>({ items: await summaries(c, rows.map((r) => describeLounge(r, viewer))) });
});

routes.post("/v1/voice/lounges", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins create lounges.");
  const { name } = await parseBody(c, voiceLoungeInput);
  const db = c.var.db;
  const now = Date.now();
  const id = newId(LOUNGE_PREFIX.slice(0, -1), now);
  const row = { id, kind: "lounge" as const, conversationId: null, name, enabled: true, mode: "voice" as const, createdAt: now, updatedAt: now, createdBy: viewer.id, deletedAt: null, deletedBy: null };
  await db.batch([
    db.insert(schema.voiceRooms).values(row),
    auditInsert(db, c, { actorId: viewer.id, action: "voice.room_created", target: { type: "voice_room", id, label: name }, details: `Lounge "${name}" created` }),
  ]);
  return c.json<VoiceRoomSummary>(toSummary(describeLounge(row, viewer), null), 201);
});

routes.delete("/v1/voice/lounges/:id", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins remove lounges.");
  const access = await requireRoom(c, viewer, c.req.param("id"));
  if (access.meta.kind !== "lounge") notFound("That lounge");
  const db = c.var.db;
  const now = Date.now();
  await db.batch([
    db.update(schema.voiceRooms).set({ deletedAt: now, deletedBy: viewer.id, updatedAt: now }).where(eq(schema.voiceRooms.id, access.meta.roomId)),
    auditInsert(db, c, { actorId: viewer.id, action: "voice.room_deleted", target: { type: "voice_room", id: access.meta.roomId, label: access.meta.name }, details: "Lounge removed" }),
  ]);
  await roomStub(c.env, access.meta.roomId).shutDown();
  return c.body(null, 204);
});

/** One room: who is in it and on which devices. The room page and the pre-join check read this. */
routes.get("/v1/voice/rooms/:id", async (c) => {
  const viewer = requireViewer(c);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  const state = await roomStub(c.env, access.meta.roomId).snapshot(access.meta);
  return c.json({ summary: toSummary(access, presence(state)), room: state, joinProblem: access.joinProblem });
});

routes.patch("/v1/voice/rooms/:id", async (c) => {
  const viewer = requireViewer(c);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  if (!access.canManage) forbidden("Only Admins and Superadmins change voice room settings.");
  const patch = await parseBody(c, voiceRoomPatch);
  if (patch.name !== undefined && access.meta.kind !== "lounge") invalid("Channel rooms take the channel's name. Rename the channel instead.");
  const db = c.var.db;
  const now = Date.now();
  const id = access.meta.roomId;
  const next = { enabled: patch.enabled ?? access.enabled, mode: patch.mode ?? access.meta.mode };
  const changes = [
    patch.enabled !== undefined && patch.enabled !== access.enabled ? (patch.enabled ? "switched on" : "switched off") : null,
    patch.mode !== undefined && patch.mode !== access.meta.mode ? `mode set to ${patch.mode}` : null,
    patch.name !== undefined && patch.name !== access.meta.name ? `renamed to "${patch.name}"` : null,
  ].filter((x): x is string => x !== null);
  const write =
    access.meta.kind === "lounge"
      ? db.update(schema.voiceRooms).set({ ...next, ...(patch.name ? { name: patch.name } : {}), updatedAt: now }).where(eq(schema.voiceRooms.id, id))
      : db
          .insert(schema.voiceRooms)
          .values({ id, kind: "channel", conversationId: id, name: null, ...next, createdAt: now, updatedAt: now, createdBy: viewer.id })
          .onConflictDoUpdate({ target: schema.voiceRooms.id, set: { ...next, updatedAt: now, deletedAt: null, deletedBy: null } });
  const label = patch.name ?? access.meta.name;
  await db.batch([
    write,
    auditInsert(db, c, { actorId: viewer.id, action: "voice.room_updated", target: { type: "voice_room", id, label }, details: changes.length > 0 ? `Voice room ${changes.join(", ")}` : "Voice room saved with no change" }),
  ]);
  if (next.enabled === false && access.enabled) await roomStub(c.env, id).shutDown();
  const updated = { ...access, enabled: next.enabled, meta: { ...access.meta, mode: next.mode, name: label } };
  return c.json<VoiceRoomSummary>(toSummary(updated, next.enabled ? presence(await roomStub(c.env, id).snapshot(updated.meta)) : null));
});

/**
 * Joins on one device: a Realtime session, TURN credentials and a socket token
 * (3 subrequests plus the room). The viewer's other devices in the room keep
 * their place with microphone and sound off (the two-device rule).
 */
routes.post("/v1/voice/rooms/:id/join", async (c) => {
  const viewer = requireViewer(c);
  const config = requireVoiceConfig(c.env);
  const input = await parseBody(c, voiceJoinInput);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  assertCanJoin(access);
  const [sessionId, ice, person] = await Promise.all([newSession(config), iceServers(config), voicePerson(c, viewer.id)]);
  const { room, handedOff } = await roomStub(c.env, access.meta.roomId).admit(access.meta, { person, deviceId: input.deviceId, kind: input.kind, sessionId, muted: input.muted, status: input.status });
  const socketToken = await signSocketToken(c.env.AUTH_SECRET, access.meta.roomId, viewer.id, input.deviceId);
  return c.json<VoiceJoinResult>({ room, deviceId: input.deviceId, sessionId, iceServers: ice, socketToken, handedOff });
});

routes.post("/v1/voice/rooms/:id/leave", async (c) => {
  const viewer = requireViewer(c);
  const { deviceId, everywhere } = await parseBody(c, voiceLeaveInput);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  const room = unwrap(await roomStub(c.env, access.meta.roomId).leave(viewer.id, deviceId, everywhere));
  return c.json({ room });
});

/** Mute for the room, move or disconnect a person. Admins, Superadmins and the project's lead; audited. */
routes.post("/v1/voice/rooms/:id/moderation", async (c) => {
  const viewer = requireViewer(c);
  const input = await parseBody(c, voiceModerationInput);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  if (!access.canModerate) forbidden("Only Admins, Superadmins and the project's lead moderate this room.");
  if (input.userId === viewer.id) invalid("Use your own controls to mute or leave.");
  const db = c.var.db;
  const target = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, input.userId)).get();
  if (!target) notFound("That person");
  let toName: string | undefined;
  if (input.action === "move") {
    const dest = await requireRoom(c, viewer, input.toRoomId ?? "");
    if (dest.meta.roomId === access.meta.roomId) invalid("Choose a different room.");
    if (!dest.enabled || dest.meta.kind === "dm") invalid("Move people to a channel room or lounge that is switched on.");
    toName = dest.meta.kind === "lounge" ? dest.meta.name : `#${dest.meta.name}`;
  }
  const count = unwrap(await roomStub(c.env, access.meta.roomId).moderate(input.action, input.userId, viewer.name, input.toRoomId));
  const where = access.meta.kind === "lounge" ? access.meta.name : `#${access.meta.name}`;
  const action = input.action === "mute" ? "voice.person_muted" : input.action === "move" ? "voice.person_moved" : "voice.person_disconnected";
  const details =
    input.action === "mute" ? `Muted for the room in ${where}` : input.action === "move" ? `Moved from ${where} to ${toName ?? "another room"}` : `Disconnected from ${where}`;
  await auditInsert(db, c, { actorId: viewer.id, action, target: { type: "person", id: target.id, label: target.name }, details, metadata: { roomId: access.meta.roomId, devices: count } });
  return c.json({ devices: count });
});

routes.route("/", trackRoutes);
routes.route("/", callRoutes);
