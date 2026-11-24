import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { VoiceJoinResult, VoiceRoomState, VoiceRoomSummary } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { db, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Voice room settings, lounges, moderation, DM calls and sockets, with Cloudflare
 * Realtime mocked. Permission matrix: Member, Admin, Superadmin and a member
 * outside the room, for every endpoint (testing rules).
 * ch_monsoon: usr_ayesha Member and project lead, usr_nadia Member, usr_rafi Admin
 * and member. Outside: usr_misbah Member, usr_farhan Admin. usr_tanvir Superadmin.
 */

const voiceEnv = { ...env, VOICE_ENABLED: "true", REALTIME_APP_ID: "app-1", REALTIME_APP_TOKEN: "app-token", TURN_KEY_ID: "turn-1", TURN_KEY_API_TOKEN: "turn-token" };

function stubRealtime(): void {
  let n = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/sessions/new")) return Response.json({ sessionId: `rt-admin-${++n}` });
    if (url.includes("/generate-ice-servers")) return Response.json({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
    if (url.endsWith("/tracks/new")) {
      const tracks = (JSON.parse(String(init?.body)) as { tracks: { location: string }[] }).tracks;
      return tracks[0]?.location === "local"
        ? Response.json({ sessionDescription: { type: "answer", sdp: "a" } })
        : Response.json({ requiresImmediateRenegotiation: true, sessionDescription: { type: "offer", sdp: "o" }, tracks: tracks.map((t, i) => ({ ...t, mid: String(i) })) });
    }
    return Response.json({});
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
});

async function v(method: string, path: string, as: string | null, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const h: Record<string, string> = { accept: "application/json", ...headers };
  if (as) h.cookie = await sessionFor(as);
  if (body !== undefined) h["content-type"] = "application/json";
  const res = await worker.fetch(new Request(`https://brain.test${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), voiceEnv as typeof env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

async function vj<T>(method: string, path: string, as: string, body?: unknown, status = 200): Promise<T> {
  const res = await v(method, path, as, body);
  const data = await res.json().catch(() => null);
  if (res.status !== status) throw new Error(`${method} ${path} as ${as} -> ${res.status}, expected ${status}: ${JSON.stringify(data)}`);
  return data as T;
}

let deviceCount = 0;
const newDevice = () => `admin-dev-${String(++deviceCount).padStart(4, "0")}`;

async function join(roomId: string, as: string, deviceId = newDevice()): Promise<VoiceJoinResult> {
  return vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${roomId}/join`, as, { deviceId, kind: "laptop" });
}

async function audits(action: string) {
  return db().select().from(schema.auditLog).where(eq(schema.auditLog.action, action as never)).all();
}

describe("Voice: room settings", () => {
  it("company channel rooms start off; Admins switch them on and off, audited, and Members cannot", async () => {
    stubRealtime();
    expect((await v("POST", "/api/v1/voice/rooms/ch_random/join", "usr_misbah", { deviceId: newDevice(), kind: "laptop" })).status).toBe(409);
    expect((await v("PATCH", "/api/v1/voice/rooms/ch_random", "usr_misbah", { enabled: true })).status).toBe(403);
    const on = await vj<VoiceRoomSummary>("PATCH", "/api/v1/voice/rooms/ch_random", "usr_farhan", { enabled: true, mode: "music" });
    expect(on).toMatchObject({ enabled: true, mode: "music", canManage: true });
    const joined = await join("ch_random", "usr_misbah");
    expect(joined.room.mode).toBe("music");
    const row = await db().select().from(schema.voiceRooms).where(eq(schema.voiceRooms.id, "ch_random")).get();
    expect(row).toMatchObject({ enabled: true, mode: "music", kind: "channel", conversationId: "ch_random" });
    expect((await audits("voice.room_updated")).some((a) => a.targetId === "ch_random" && a.details.includes("switched on"))).toBe(true);
    // Switching off sends everyone out.
    await vj("PATCH", "/api/v1/voice/rooms/ch_random", "usr_tanvir", { enabled: false });
    const room = await vj<{ room: VoiceRoomState }>("GET", "/api/v1/voice/rooms/ch_random", "usr_misbah");
    expect(room.room.devices).toHaveLength(0);
  });

  it("DM rooms cannot be switched off by anyone, and channel rooms cannot be renamed", async () => {
    expect((await v("PATCH", "/api/v1/voice/rooms/dm_farhan_tanvir", "usr_tanvir", { enabled: false })).status).toBe(403);
    expect((await v("PATCH", "/api/v1/voice/rooms/ch_general", "usr_tanvir", { name: "Renamed" })).status).toBe(400);
  });
});

describe("Voice: lounges", () => {
  it("Admins create and remove lounges, audited; everyone can join; Members cannot create", async () => {
    stubRealtime();
    expect((await v("POST", "/api/v1/voice/lounges", "usr_misbah", { name: "Lab lounge" })).status).toBe(403);
    const lounge = await vj<VoiceRoomSummary>("POST", "/api/v1/voice/lounges", "usr_rafi", { name: "Lab lounge" }, 201);
    expect(lounge.roomId).toMatch(/^lng_/);
    expect(lounge.kind).toBe("lounge");
    const list = await vj<{ items: VoiceRoomSummary[] }>("GET", "/api/v1/voice/lounges", "usr_nadia");
    expect(list.items.map((l) => l.name)).toContain("Lab lounge");
    expect(list.items[0]?.canManage).toBe(false);
    await join(lounge.roomId, "usr_nadia");
    expect((await v("DELETE", `/api/v1/voice/lounges/${lounge.roomId}`, "usr_nadia")).status).toBe(403);
    expect((await v("DELETE", `/api/v1/voice/lounges/${lounge.roomId}`, "usr_rafi")).status).toBe(204);
    expect((await v("POST", `/api/v1/voice/rooms/${lounge.roomId}/join`, "usr_nadia", { deviceId: newDevice(), kind: "laptop" })).status).toBe(404);
    expect((await audits("voice.room_created")).some((a) => a.targetId === lounge.roomId)).toBe(true);
    expect((await audits("voice.room_deleted")).some((a) => a.targetId === lounge.roomId)).toBe(true);
    const row = await db().select().from(schema.voiceRooms).where(eq(schema.voiceRooms.id, lounge.roomId)).get();
    expect(row?.deletedBy).toBe("usr_rafi");
  });
});

describe("Voice: moderation", () => {
  it("the project lead, Admins and Superadmins mute, disconnect and move people, audited; Members and outsiders cannot", async () => {
    stubRealtime();
    await join("ch_monsoon", "usr_nadia");
    expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/moderation", "usr_tahmina", { action: "mute", userId: "usr_nadia" })).status).toBe(403);
    expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/moderation", "usr_misbah", { action: "mute", userId: "usr_nadia" })).status).toBe(403);
    // usr_ayesha is a Member but leads Monsoon Sensors.
    await vj("POST", "/api/v1/voice/rooms/ch_monsoon/moderation", "usr_ayesha", { action: "mute", userId: "usr_nadia" });
    let room = await vj<{ room: VoiceRoomState }>("GET", "/api/v1/voice/rooms/ch_monsoon", "usr_nadia");
    expect(room.room.devices.filter((d) => d.userId === "usr_nadia").every((d) => d.muted)).toBe(true);
    const muted = (await audits("voice.person_muted")).find((a) => a.targetId === "usr_nadia");
    expect(muted).toMatchObject({ actorId: "usr_ayesha", targetType: "person", details: "Muted for the room in #monsoon-sensors" });

    expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/moderation", "usr_rafi", { action: "move", userId: "usr_nadia" })).status).toBe(400);
    await vj("POST", "/api/v1/voice/rooms/ch_monsoon/moderation", "usr_tanvir", { action: "disconnect", userId: "usr_nadia" });
    room = await vj<{ room: VoiceRoomState }>("GET", "/api/v1/voice/rooms/ch_monsoon", "usr_nadia");
    expect(room.room.devices.some((d) => d.userId === "usr_nadia")).toBe(false);
    expect((await audits("voice.person_disconnected")).some((a) => a.actorId === "usr_tanvir" && a.targetId === "usr_nadia")).toBe(true);
    // Nobody to moderate any more.
    expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/moderation", "usr_tanvir", { action: "mute", userId: "usr_nadia" })).status).toBe(404);
  });

  it("moves a person to another room that is on, audited", async () => {
    stubRealtime();
    await join("ch_bangla_nlp", "usr_nadia");
    await vj("POST", "/api/v1/voice/rooms/ch_bangla_nlp/moderation", "usr_rafi", { action: "move", userId: "usr_nadia", toRoomId: "ch_monsoon" });
    const moved = (await audits("voice.person_moved")).find((a) => a.targetId === "usr_nadia");
    expect(moved?.details).toBe("Moved from #bangla-nlp-corpus to #monsoon-sensors");
    expect((await v("POST", "/api/v1/voice/rooms/ch_bangla_nlp/moderation", "usr_rafi", { action: "mute", userId: "usr_rafi" })).status).toBe(400);
  });

  it("nobody moderates DM calls", async () => {
    stubRealtime();
    await join("dm_farhan_tanvir", "usr_farhan");
    expect((await v("POST", "/api/v1/voice/rooms/dm_farhan_tanvir/moderation", "usr_tanvir", { action: "mute", userId: "usr_farhan" })).status).toBe(403);
  });
});

describe("Voice: DM calls", () => {
  it("rings the other person by push and line, and they answer", async () => {
    stubRealtime();
    const started = await vj<{ ringing: string[]; doNotDisturb: string[]; room: VoiceRoomState }>("POST", "/api/v1/voice/calls", "usr_misbah", { conversationId: "dm_misbah_nadia" }, 201);
    expect(started.ringing).toEqual(["usr_nadia"]);
    expect(started.room.ring?.pendingIds).toEqual(["usr_nadia"]);
    const push = await db().select().from(schema.outbox).where(and(eq(schema.outbox.channel, "push"), eq(schema.outbox.recipient, "usr_nadia"))).all();
    expect(push.some((p) => (p.payload as { title: string }).title === "Misbah Khan is calling you")).toBe(true);
    const answered = await vj<{ room: VoiceRoomState }>("POST", "/api/v1/voice/calls/dm_misbah_nadia/answer", "usr_nadia");
    expect(answered.room.ring).toBeNull();
    expect((await v("POST", "/api/v1/voice/calls/dm_misbah_nadia/decline", "usr_nadia")).status).toBe(409);
  });

  it("does not ring people with Do not disturb on", async () => {
    stubRealtime();
    expect(await vj("PUT", "/api/v1/voice/me", "usr_imran", { doNotDisturb: true })).toEqual({ doNotDisturb: true });
    const started = await vj<{ ringing: string[]; doNotDisturb: string[] }>("POST", "/api/v1/voice/calls", "usr_misbah", { conversationId: "dm_farhan_imran_misbah", video: true }, 201);
    expect(started.ringing).toEqual(["usr_farhan"]);
    expect(started.doNotDisturb).toEqual(["usr_imran"]);
    await vj("POST", "/api/v1/voice/calls/dm_farhan_imran_misbah/decline", "usr_farhan");
    await vj("PUT", "/api/v1/voice/me", "usr_imran", { doNotDisturb: false });
  });

  it("only the caller cancels; channels never ring; outsiders and Superadmins outside the DM cannot call", async () => {
    stubRealtime();
    await vj("POST", "/api/v1/voice/calls", "usr_ayesha", { conversationId: "dm_ayesha_nadia" }, 201);
    expect((await v("POST", "/api/v1/voice/calls/dm_ayesha_nadia/cancel", "usr_nadia")).status).toBe(403);
    expect(await vj("POST", "/api/v1/voice/calls/dm_ayesha_nadia/cancel", "usr_ayesha")).toEqual({ cancelled: 1 });
    expect((await v("POST", "/api/v1/voice/calls", "usr_misbah", { conversationId: "ch_scriptor" })).status).toBe(400);
    expect((await v("POST", "/api/v1/voice/calls", "usr_tanvir", { conversationId: "dm_misbah_nadia" })).status).toBe(403);
    expect((await v("POST", "/api/v1/voice/calls", "usr_farhan", { conversationId: "dm_misbah_nadia" })).status).toBe(403);
  });
});

describe("Voice: sockets", () => {
  it("opens the room socket only with the session, the device's token and an upgrade", async () => {
    stubRealtime();
    const joined = await join("ch_scriptor", "usr_misbah");
    const path = `/ws/voice/rooms/ch_scriptor?device=${joined.deviceId}&token=${encodeURIComponent(joined.socketToken)}`;
    expect((await v("GET", path, "usr_misbah")).status).toBe(426);
    expect((await v("GET", path, "usr_farhan", undefined, { upgrade: "websocket" })).status).toBe(403);
    expect((await v("GET", `/ws/voice/rooms/ch_scriptor?device=${joined.deviceId}&token=1.bad`, "usr_misbah", undefined, { upgrade: "websocket" })).status).toBe(403);
    expect((await v("GET", path, null, undefined, { upgrade: "websocket" })).status).toBe(401);
    const res = await v("GET", path, "usr_misbah", undefined, { upgrade: "websocket" });
    expect(res.status).toBe(101);
    const ws = res.webSocket;
    if (!ws) throw new Error("No socket");
    ws.accept();
    const first = await new Promise<string>((resolve) => ws.addEventListener("message", (e) => resolve(String(e.data)), { once: true }));
    expect((JSON.parse(first) as { type: string; room: VoiceRoomState }).room.devices.find((d) => d.deviceId === joined.deviceId)?.connected).toBe(true);
    ws.close();
  });

  it("opens the line socket for any signed-in person", async () => {
    const res = await v("GET", "/ws/voice/line", "usr_nadia", undefined, { upgrade: "websocket" });
    expect(res.status).toBe(101);
    res.webSocket?.accept();
    res.webSocket?.close();
    expect((await v("GET", "/ws/voice/line", null, undefined, { upgrade: "websocket" })).status).toBe(401);
  });
});

/** Every endpoint, for Member, Admin, Superadmin and a member outside the room (ch_monsoon). */
describe("Voice: permission matrix", () => {
  const people = { member: "usr_nadia", admin: "usr_rafi", superadmin: "usr_tanvir", outsider: "usr_misbah" } as const;
  type Who = keyof typeof people;
  const read: Record<Who, number> = { member: 200, admin: 200, superadmin: 200, outsider: 403 };

  for (const who of Object.keys(people) as Who[]) {
    it(`${who}: room read, join, tracks, leave, settings and moderation`, async () => {
      stubRealtime();
      const as = people[who];
      expect((await v("GET", "/api/v1/voice", as)).status).toBe(200);
      expect((await v("GET", "/api/v1/voice/lounges", as)).status).toBe(200);
      expect((await v("GET", "/api/v1/voice/rooms?conversationIds=ch_monsoon", as)).status).toBe(200);
      expect((await v("GET", "/api/v1/voice/rooms/ch_monsoon", as)).status).toBe(read[who]);
      const deviceId = newDevice();
      const joinRes = await v("POST", "/api/v1/voice/rooms/ch_monsoon/join", as, { deviceId, kind: "laptop" });
      expect(joinRes.status).toBe(read[who]);
      const joined = who === "outsider" ? { sessionId: "rt-none" } : ((await joinRes.json()) as VoiceJoinResult);
      const s = { deviceId, sessionId: joined.sessionId };
      const offer = { type: "offer", sdp: "v=0" };
      expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/tracks/publish", as, { ...s, offer, tracks: [{ mid: "0", name: "mic" }] })).status).toBe(read[who]);
      expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/tracks/pull", as, { ...s, tracks: [{ deviceId, name: "mic" }] })).status).toBe(read[who]);
      expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/tracks/renegotiate", as, { ...s, answer: { type: "answer", sdp: "a" } })).status).toBe(read[who]);
      expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/tracks/layer", as, { ...s, mid: "0", rid: "f" })).status).toBe(read[who]);
      expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/tracks/close", as, { ...s, mids: ["0"], unpublish: ["mic"] })).status).toBe(read[who]);
      const manage = { member: 403, admin: 200, superadmin: 200, outsider: 403 }[who];
      expect((await v("PATCH", "/api/v1/voice/rooms/ch_monsoon", as, { mode: "voice" })).status).toBe(manage);
      // usr_ayesha (the lead) is the target: nadia is a Member, so 403; the others moderate or are outside.
      const moderate = { member: 403, admin: 200, superadmin: 200, outsider: 403 }[who];
      if (who === "admin" || who === "superadmin") await join("ch_monsoon", "usr_ayesha");
      expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/moderation", as, { action: "mute", userId: "usr_ayesha" })).status).toBe(moderate);
      expect((await v("POST", "/api/v1/voice/rooms/ch_monsoon/leave", as, { deviceId })).status).toBe(read[who]);
      const lounge = { member: 403, admin: 201, superadmin: 201, outsider: 403 }[who];
      expect((await v("POST", "/api/v1/voice/lounges", as, { name: `Lounge ${who}` })).status).toBe(lounge);
      expect((await v("PUT", "/api/v1/voice/me", as, { doNotDisturb: false })).status).toBe(200);
    });
  }
});
