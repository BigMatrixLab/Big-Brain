import type { SessionDescriptionInit, VoicePullResult, VoiceTrackKind } from "@big-brain/types";
import { voiceCloseInput, voiceLayerInput, voicePublishInput, voicePullInput, voiceRenegotiateInput } from "@big-brain/validation";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { forbidden } from "../../common/errors";
import { parseBody } from "../../common/validate";
import { requireRoomActor } from "./actor";
import { assertCanJoin, roomStub } from "./access";
import { closeTracks, publishTracks, pullTracks, renegotiate, requireVoiceConfig, setLayer } from "./realtime";
import { unwrap } from "./service";

/*
 * Track negotiation, forwarded to Cloudflare Realtime (plan, "How a join works").
 * Each request checks the session and room access in D1, then asks the room that
 * the device and its Realtime session are in it, then makes one Realtime call.
 * A device can pull only tracks published by devices in the same room.
 */
export const trackRoutes = new Hono<AppEnv>();

async function context(c: Context<AppEnv>) {
  const actor = await requireRoomActor(c, c.req.param("id") ?? "");
  const config = requireVoiceConfig(c.env);
  assertCanJoin(actor.access);
  // "viewer" is whoever is calling: a person, or a guest (only id is used below).
  return { viewer: { id: actor.userId }, config, room: roomStub(c.env, actor.access.meta.roomId) };
}

trackRoutes.post("/v1/voice/rooms/:id/tracks/publish", async (c) => {
  const { viewer, config, room } = await context(c);
  const input = await parseBody(c, voicePublishInput);
  unwrap(await room.checkDevice(viewer.id, input.deviceId, input.sessionId));
  const refused = await room.shareBlocked(viewer.id, input.tracks.map((t) => t.name));
  if (refused) forbidden(refused);
  const answer = await publishTracks(config, input.sessionId, input.offer, input.tracks);
  unwrap(await room.publish(viewer.id, input.deviceId, input.sessionId, input.tracks.map((t) => ({ name: t.name, kind: t.name as VoiceTrackKind }))));
  return c.json<{ answer: SessionDescriptionInit }>({ answer });
});

trackRoutes.post("/v1/voice/rooms/:id/tracks/pull", async (c) => {
  const { viewer, config, room } = await context(c);
  const input = await parseBody(c, voicePullInput);
  const resolved = unwrap(await room.resolve(viewer.id, input.deviceId, input.sessionId, input.tracks));
  const allowed = resolved.flatMap((r, i) => (r.sessionId && r.deviceId !== input.deviceId ? [{ ...r, sessionId: r.sessionId, rid: input.tracks[i]?.rid }] : []));
  const tracks: VoicePullResult["tracks"] = resolved
    .filter((r) => !allowed.some((a) => a.deviceId === r.deviceId && a.name === r.name))
    .map((r) => ({ deviceId: r.deviceId, name: r.name, mid: null, problem: "That track is not in this room." }));
  if (allowed.length === 0) return c.json<VoicePullResult>({ offer: null, tracks });
  const pulled = await pullTracks(config, input.sessionId, allowed.map((a) => ({ sessionId: a.sessionId, trackName: a.name, ...(a.rid ? { rid: a.rid } : {}) })));
  for (const a of allowed) {
    const hit = pulled.tracks.find((t) => t.sessionId === a.sessionId && t.trackName === a.name);
    tracks.push({ deviceId: a.deviceId, name: a.name, mid: hit?.mid ?? null, problem: hit?.errorCode || !hit?.mid ? "That track could not be opened." : null });
  }
  return c.json<VoicePullResult>({ offer: pulled.offer, tracks });
});

trackRoutes.post("/v1/voice/rooms/:id/tracks/renegotiate", async (c) => {
  const { viewer, config, room } = await context(c);
  const input = await parseBody(c, voiceRenegotiateInput);
  unwrap(await room.checkDevice(viewer.id, input.deviceId, input.sessionId));
  await renegotiate(config, input.sessionId, input.answer);
  return c.json({ ok: true });
});

trackRoutes.post("/v1/voice/rooms/:id/tracks/close", async (c) => {
  const { viewer, config, room } = await context(c);
  const input = await parseBody(c, voiceCloseInput);
  unwrap(await room.unpublish(viewer.id, input.deviceId, input.sessionId, input.unpublish));
  const answer = await closeTracks(config, input.sessionId, input.mids, input.offer);
  return c.json<{ answer: SessionDescriptionInit | null }>({ answer });
});

/** Switches a pulled camera or stream to another layer: a live card's preview, or full quality for the stream in focus. */
trackRoutes.post("/v1/voice/rooms/:id/tracks/layer", async (c) => {
  const { viewer, config, room } = await context(c);
  const input = await parseBody(c, voiceLayerInput);
  unwrap(await room.checkDevice(viewer.id, input.deviceId, input.sessionId));
  await setLayer(config, input.sessionId, input.mid, input.rid);
  return c.json({ ok: true });
});
