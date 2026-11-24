import { schema } from "@big-brain/db";
import type { VoiceLineEvent, VoiceRoomState } from "@big-brain/types";
import { voiceCallInput, voiceMeInput } from "@big-brain/validation";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { invalid } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { newId } from "../../lib/ids";
import { assertCanJoin, lineStub, requireRoom, roomStub } from "./access";
import { requireVoiceConfig } from "./realtime";
import { unwrap, voicePerson } from "./service";

/*
 * DM calls (plan, section 3 "Ringing"). Starting a call rings every device of
 * the other people: their line sockets (in-app card) and a Web Push through the
 * Dispatcher. People with Do not disturb on are not rung. Rooms in channels
 * never ring. Ringing stops after 30 seconds, or when everyone has answered or
 * declined. Nothing about the call is stored.
 */
export const callRoutes = new Hono<AppEnv>();

const MAX_CALLEES = 8;

callRoutes.post("/v1/voice/calls", async (c) => {
  const viewer = requireViewer(c);
  requireVoiceConfig(c.env);
  const { conversationId, video } = await parseBody(c, voiceCallInput);
  const access = await requireRoom(c, viewer, conversationId);
  if (access.meta.kind !== "dm") invalid("Calls ring only in direct messages. Join the channel's room instead.");
  assertCanJoin(access);
  const db = c.var.db;
  const others = (
    await db
      .select({ id: schema.users.id })
      .from(schema.conversationMembers)
      .innerJoin(schema.users, eq(schema.users.id, schema.conversationMembers.userId))
      .where(and(eq(schema.conversationMembers.conversationId, conversationId), isNull(schema.conversationMembers.leftAt), eq(schema.users.status, "active")))
      .all()
  )
    .map((r) => r.id)
    .filter((id) => id !== viewer.id)
    .slice(0, MAX_CALLEES);
  const dnd = await Promise.all(others.map((id) => lineStub(c.env, id).doNotDisturb()));
  const ringIds = others.filter((_, i) => !dnd[i]);
  const doNotDisturb = others.filter((_, i) => dnd[i]);
  const caller = await voicePerson(c, viewer.id);
  const room = await roomStub(c.env, conversationId).ring(access.meta, viewer.id, ringIds, video);
  const ring = room.ring;
  if (ring && ringIds.length > 0) {
    const event: VoiceLineEvent = { type: "ring", roomId: conversationId, conversationId, caller, video, startedAt: ring.startedAt };
    await Promise.all(ringIds.map((id) => lineStub(c.env, id).deliver(event)));
    const now = Date.now();
    // One statement: at most 8 rows of 9 columns stays under D1's 100 bound parameters.
    await db.insert(schema.outbox).values(
      ringIds.map((id) => ({
        id: newId("out", now),
        channel: "push" as const,
        recipient: id,
        payload: { title: `${caller.name} is calling you`, body: video ? "Video call. Open Big Brain to answer." : "Voice call. Open Big Brain to answer.", url: `/chat/?c=${conversationId}&call=1` },
        status: "pending" as const,
        nextAttemptAt: now,
        createdAt: now,
      })),
    );
    kickDispatcher(c.env, c.executionCtx);
  }
  return c.json<{ room: VoiceRoomState; ringing: string[]; doNotDisturb: string[] }>({ room, ringing: ringIds, doNotDisturb }, 201);
});

for (const answer of ["answer", "decline"] as const) {
  callRoutes.post(`/v1/voice/calls/:id/${answer}`, async (c) => {
    const viewer = requireViewer(c);
    requireVoiceConfig(c.env);
    const access = await requireRoom(c, viewer, c.req.param("id"));
    if (access.meta.kind !== "dm") invalid("Only direct message calls ring.");
    const room = unwrap(await roomStub(c.env, access.meta.roomId).settle(viewer.id, answer === "answer" ? "answered" : "declined"));
    // Stops the ringing on the person's other devices.
    await lineStub(c.env, viewer.id).deliver({ type: "ring_ended", roomId: access.meta.roomId, reason: answer === "answer" ? "answered" : "declined" });
    return c.json({ room });
  });
}

callRoutes.post("/v1/voice/calls/:id/cancel", async (c) => {
  const viewer = requireViewer(c);
  requireVoiceConfig(c.env);
  const access = await requireRoom(c, viewer, c.req.param("id"));
  const pending = unwrap(await roomStub(c.env, access.meta.roomId).cancelRing(viewer.id));
  await Promise.all(pending.map((id) => lineStub(c.env, id).deliver({ type: "ring_ended", roomId: access.meta.roomId, reason: "cancelled" })));
  return c.json({ cancelled: pending.length });
});

/** The viewer's Do not disturb switch: while on, DM calls do not ring them. */
callRoutes.put("/v1/voice/me", async (c) => {
  const viewer = requireViewer(c);
  const { doNotDisturb } = await parseBody(c, voiceMeInput);
  return c.json({ doNotDisturb: await lineStub(c.env, viewer.id).setDoNotDisturb(doNotDisturb) });
});
