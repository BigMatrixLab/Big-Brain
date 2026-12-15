import { schema } from "@big-brain/db";
import type { VoiceJoinResult, VoiceRoomSummary, VoiceStatusInfo } from "@big-brain/types";
import { voiceInviteInput, voiceJoinInput, voiceLeaveInput, voiceModerationInput, voiceRoomPatch, voiceRoomsQuery, voiceStageInput } from "@big-brain/validation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import { canRead } from "../chat/access";
import { actorPerson, requireRoomActor } from "./actor";
import { isGuestId, meetingById } from "./guest";
import { announceVoiceChannels, assertCanJoin, describeConversationRoom, lineStub, loadSettings, requireRoom, roomStub } from "./access";
import { accessRoutes } from "./access-routes";
import { guestRoutes } from "./guest-routes";
import { callRoutes } from "./call-routes";
import { channelRoutes } from "./channel-routes";
import { channelMeetings } from "./meetings";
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

/**
 * Who is in each DM's call, for the chat list. Text channels no longer have rooms,
 * so they are left out, as are DMs the viewer cannot read.
 */
routes.get("/v1/voice/rooms", async (c) => {
  const viewer = requireViewer(c);
  const { conversationIds } = parseQuery(c, voiceRoomsQuery);
  const db = c.var.db;
  if (conversationIds.length === 0) return c.json<{ items: VoiceRoomSummary[] }>({ items: [] });
  const convs = await db.select().from(schema.conversations).where(and(inArray(schema.conversations.id, conversationIds), isNull(schema.conversations.deletedAt))).all();
  const members = await db
    .select()
    .from(schema.conversationMembers)
    .where(and(eq(schema.conversationMembers.userId, viewer.id), isNull(schema.conversationMembers.leftAt), inArray(schema.conversationMembers.conversationId, conversationIds)))
    .all();
  const memberOf = new Map(members.map((m) => [m.conversationId, m]));
  const readable = convs.filter((conv) => canRead(conv, memberOf.get(conv.id) ?? null, viewer));
  const settings = await loadSettings(db, readable.map((r) => r.id));
  // DM rooms and huddles show in their own conversation; the list names them by it, so the name here is not used.
  const rooms = readable.map((conv) => describeConversationRoom(conv, memberOf.get(conv.id) ?? null, viewer, settings.get(conv.id), conv.kind === "dm" ? "Call" : conv.name));
  return c.json<{ items: VoiceRoomSummary[] }>({ items: await summaries(c, rooms) });
});

/** One room: who is in it and on which devices. The room page and the pre-join check read this. */
routes.get("/v1/voice/rooms/:id", async (c) => {
  const { access, viewer } = await requireRoomActor(c, c.req.param("id"));
  const [state, meetings] = await Promise.all([roomStub(c.env, access.meta.roomId).snapshot(access.meta), access.meta.kind === "lounge" && viewer ? channelMeetings(c.var.db, viewer, [access.meta.roomId]) : Promise.resolve(new Map())]);
  return c.json({ summary: toSummary(access, presence(state)), room: state, joinProblem: access.joinProblem, meeting: meetings.get(access.meta.roomId) ?? null });
});

routes.patch("/v1/voice/rooms/:id", async (c) => {
  const viewer = requireViewer(c);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  // Only voice channels have settings; nobody manages a DM's call or a huddle.
  if (!access.canManage || access.meta.kind !== "lounge") forbidden("Only Admins and Superadmins change voice channel settings.");
  const patch = await parseBody(c, voiceRoomPatch);
  const db = c.var.db;
  const now = Date.now();
  const id = access.meta.roomId;
  const current = (await loadSettings(db, [id])).get(id);
  if (!current) notFound("That voice channel");
  const next = { enabled: patch.enabled ?? access.enabled, mode: patch.mode ?? access.meta.mode };
  const changes = [
    patch.enabled !== undefined && patch.enabled !== access.enabled ? (patch.enabled ? "switched on" : "switched off") : null,
    patch.mode !== undefined && patch.mode !== access.meta.mode ? `mode set to ${patch.mode}` : null,
    patch.name !== undefined && patch.name !== access.meta.name ? `renamed to "${patch.name}"` : null,
    patch.position !== undefined && patch.position !== current.position ? `moved to position ${patch.position}` : null,
  ].filter((x): x is string => x !== null);
  const label = patch.name ?? access.meta.name;
  await db.batch([
    db
      .update(schema.voiceRooms)
      .set({ ...next, ...(patch.name !== undefined ? { name: patch.name } : {}), ...(patch.position !== undefined ? { position: patch.position } : {}), updatedAt: now })
      .where(eq(schema.voiceRooms.id, id)),
    auditInsert(db, c, { actorId: viewer.id, action: "voice.room_updated", target: { type: "voice_room", id, label }, details: changes.length > 0 ? `Voice room ${changes.join(", ")}` : "Voice room saved with no change" }),
  ]);
  if (next.enabled === false && access.enabled) await roomStub(c.env, id).shutDown();
  if (changes.length > 0) announceVoiceChannels(c);
  const updated = { ...access, enabled: next.enabled, meta: { ...access.meta, mode: next.mode, name: label } };
  return c.json<VoiceRoomSummary>(toSummary(updated, next.enabled ? presence(await roomStub(c.env, id).snapshot(updated.meta)) : null));
});

/**
 * Joins on one device: a Realtime session, TURN credentials and a socket token
 * (3 subrequests plus the room). The viewer's other devices in the room keep
 * their place with microphone and sound off (the two-device rule).
 */
routes.post("/v1/voice/rooms/:id/join", async (c) => {
  const input = await parseBody(c, voiceJoinInput);
  const actor = await requireRoomActor(c, c.req.param("id"));
  const config = requireVoiceConfig(c.env);
  const { access } = actor;
  assertCanJoin(access);
  const stub = roomStub(c.env, access.meta.roomId);
  let muted = input.muted;
  if (access.meta.kind === "guest") {
    const meeting = await meetingById(c.var.db, access.meta.roomId);
    if (!meeting) notFound("That meeting");
    // The room's size limit counts people, not devices; someone already in may add a device.
    if ((await stub.blockedIds()).includes(actor.userId)) forbidden("The host removed you from this meeting.");
    const current = await stub.snapshot(access.meta);
    if (!current.people.some((p) => p.id === actor.userId) && current.people.length >= meeting.maxPeople) conflict("This meeting is full.");
    // Guests can be set to join muted; the host and staff are not forced to.
    if (actor.guest && meeting.joinMuted) muted = true;
  }
  const [sessionId, ice, person] = await Promise.all([newSession(config), iceServers(config), actorPerson(c, actor)]);
  const { room, handedOff } = await stub.admit(access.meta, { person, deviceId: input.deviceId, kind: input.kind, sessionId, muted, status: input.status });
  const socketToken = await signSocketToken(c.env.AUTH_SECRET, access.meta.roomId, actor.userId, input.deviceId);
  return c.json<VoiceJoinResult>({ room, deviceId: input.deviceId, sessionId, iceServers: ice, socketToken, handedOff });
});

routes.post("/v1/voice/rooms/:id/leave", async (c) => {
  const { deviceId, everywhere } = await parseBody(c, voiceLeaveInput);
  const actor = await requireRoomActor(c, c.req.param("id"));
  const room = unwrap(await roomStub(c.env, actor.access.meta.roomId).leave(actor.userId, deviceId, everywhere));
  return c.json({ room });
});

/**
 * Mute for the room, stop a screen share, move or disconnect a person. Admins, Superadmins and the project's lead in
 * meeting rooms; Superadmins in a DM call they are in (no move). Audited.
 */
routes.post("/v1/voice/rooms/:id/moderation", async (c) => {
  const input = await parseBody(c, voiceModerationInput);
  const actor = await requireRoomActor(c, c.req.param("id"));
  const { access } = actor;
  const viewer = actor.viewer;
  const coHost = access.meta.kind === "guest" && !access.canModerate && (await roomStub(c.env, access.meta.roomId).isCoHost(actor.userId));
  if (!viewer && !coHost) forbidden("Only the host moderates this meeting.");
  if (!access.canModerate && !coHost) forbidden(access.meta.kind === "dm" ? "Only Superadmins moderate a call." : "Only Admins, Superadmins and the project's lead moderate this room.");
  if (input.userId === actor.userId) invalid("Use your own controls to mute or leave.");
  if (access.meta.kind === "guest" && input.userId === access.meta.hostId) forbidden("The host cannot be moderated.");
  const db = c.var.db;
  // A guest is not in the users table: the room knows their name.
  const target = isGuestId(input.userId)
    ? await guestTarget(c, access.meta.roomId, input.userId)
    : await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, input.userId)).get();
  if (!target) notFound("That person");
  let toName: string | undefined;
  if (input.action === "move" && access.meta.kind !== "lounge") invalid("People can be moved only out of a meeting room.");
  if (input.action === "move") {
    if (!viewer) forbidden("Only staff move people.");
    const dest = await requireRoom(c, viewer, input.toRoomId ?? "");
    if (dest.meta.roomId === access.meta.roomId) invalid("Choose a different room.");
    if (!dest.enabled || dest.meta.kind !== "lounge") invalid("Move people to a voice channel that is switched on.");
    toName = dest.meta.name;
  }
  const count = unwrap(await roomStub(c.env, access.meta.roomId).moderate(input.action, input.userId, actor.name, input.toRoomId));
  const where = access.meta.kind === "lounge" || access.meta.kind === "guest" ? access.meta.name : access.meta.kind === "dm" ? `a call with ${access.meta.name}` : `#${access.meta.name}`;
  const action = (
    { mute: "voice.person_muted", move: "voice.person_moved", disconnect: "voice.person_disconnected", stop_share: "voice.share_stopped" } as const
  )[input.action];
  const details = {
    mute: `Muted for the room in ${where}`,
    move: `Moved from ${where} to ${toName ?? "another room"}`,
    disconnect: `Disconnected from ${where}`,
    stop_share: `Stopped their screen share in ${where}`,
  }[input.action];
  if (viewer) await auditInsert(db, c, { actorId: viewer.id, action, target: { type: "person", id: target.id, label: target.name }, details, metadata: { roomId: access.meta.roomId, devices: count } });
  return c.json({ devices: count });
});

/**
 * The stage in a voice channel: start or end it, let someone speak, send them back to the audience, or lower a
 * hand. Admins, Superadmins and the project's lead; audited.
 */
routes.post("/v1/voice/rooms/:id/stage", async (c) => {
  const viewer = requireViewer(c);
  const input = await parseBody(c, voiceStageInput);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  if (access.meta.kind !== "lounge") invalid("Only voice channels have a stage.");
  if (!access.canModerate) forbidden("Only Admins, Superadmins and the project's lead run the stage.");
  const db = c.var.db;
  const target = input.userId ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, input.userId)).get() : undefined;
  if (input.userId && !target) notFound("That person");
  const room = unwrap(await roomStub(c.env, access.meta.roomId).stage(input.action, viewer.id, input.userId));
  const where = access.meta.name;
  const details =
    input.action === "start"
      ? `Started a stage in ${where}`
      : input.action === "end"
        ? `Ended the stage in ${where}`
        : input.action === "invite"
          ? `Invited ${target?.name ?? "someone"} to speak in ${where}`
          : input.action === "audience"
            ? `Moved ${target?.name ?? "someone"} to the audience in ${where}`
            : `Lowered ${target?.name ?? "someone"}'s hand in ${where}`;
  if (input.action !== "lower") {
    await auditInsert(db, c, { actorId: viewer.id, action: "voice.stage_changed", target: target ? { type: "person", id: target.id, label: target.name } : { type: "voice_room", id: access.meta.roomId, label: where }, details, metadata: { roomId: access.meta.roomId, action: input.action } });
  }
  return c.json({ room });
});

/** A guest in the room, as { id, name }. */
async function guestTarget(c: Context<AppEnv>, roomId: string, guestId: string): Promise<{ id: string; name: string } | undefined> {
  const state = await roomStub(c.env, roomId).snapshot((await requireRoomActor(c, roomId)).access.meta);
  const person = state.people.find((p) => p.id === guestId);
  return person ? { id: person.id, name: person.name } : undefined;
}

routes.route("/", channelRoutes);
routes.route("/", accessRoutes);
routes.route("/", trackRoutes);
routes.route("/", callRoutes);
routes.route("/", guestRoutes);

/**
 * A project's Lead or Overseer (or an Admin) invites any active person into the project channel's running meeting,
 * even someone outside the project. The person can use this meeting room only, not the channel. The invite ends when
 * the meeting does (the room clears it when it empties). Nobody outside Big Brain gets in this way.
 */
routes.post("/v1/voice/rooms/:id/invite", async (c) => {
  const viewer = requireViewer(c);
  const { userId } = await parseBody(c, voiceInviteInput);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  if (!access.canInvite) forbidden("Only the project's Leads and Overseer, Admins and Superadmins can invite someone into this meeting.");
  if (userId === viewer.id) invalid("You are already in this meeting.");
  const db = c.var.db;
  const roomId = access.meta.roomId;
  const people = presence(await roomStub(c.env, roomId).snapshot(access.meta));
  if (people.length === 0) conflict("Start the meeting first, then invite people into it.");
  const target = await db.select({ id: schema.users.id, status: schema.users.status }).from(schema.users).where(eq(schema.users.id, userId)).get();
  if (!target || target.status !== "active") notFound("That person");
  const now = Date.now();
  const items = await notifyItems(db, c.env, {
    recipientIds: [userId],
    kind: "meeting_started",
    title: `${viewer.name} invited you to a meeting in ${access.meta.name}`,
    body: "Open it to join.",
    link: `/chat/?v=${encodeURIComponent(roomId)}`,
    actorId: viewer.id,
    push: true,
    inAppAlways: true,
  });
  const [first, ...rest] = [db.insert(schema.voiceRoomPeople).values({ roomId, userId, rule: "allow", createdAt: now, createdBy: viewer.id }).onConflictDoNothing(), ...items];
  await db.batch([first as (typeof items)[number], ...rest]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json({ invited: true });
});
