import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { ChatMessagePage, VoiceChannel, VoiceJoinResult, VoicePullResult, VoiceRoomState, VoiceRoomSummary, VoiceStatusInfo } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { seed as voiceSeed } from "../src/modules/voice/seed";
import { call, db, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Voice channels and DM calls with Cloudflare Realtime mocked: a fetch stub stands in
 * for rtc.live.cloudflare.com (sessions, tracks, TURN). Nothing reaches the network.
 * Each demo project has a voice channel ("lng_scriptor" for Scriptor, from the voice seed).
 * People: usr_misbah Member in Scriptor, usr_farhan Admin and Scriptor lead,
 * usr_rafi Admin outside Bangla NLP, usr_tanvir Superadmin, usr_nadia Member outside
 * Scriptor, usr_ayesha Member and lead of Monsoon Sensors.
 */

const voiceEnv = { ...env, VOICE_ENABLED: "true", REALTIME_APP_ID: "app-1", REALTIME_APP_TOKEN: "app-token", TURN_KEY_ID: "turn-1", TURN_KEY_API_TOKEN: "turn-token" };
const RT = "https://rtc.live.cloudflare.com/v1";

interface Seen {
  method: string;
  url: string;
  body: Record<string, unknown> | null;
}

let sessions = 0;

function stubRealtime(): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    seen.push({ method: init?.method ?? "GET", url, body });
    if (url.endsWith("/sessions/new")) return Response.json({ sessionId: `rt-${++sessions}` }, { status: 201 });
    if (url.includes("/generate-ice-servers")) {
      return Response.json(
        {
          iceServers: [
            { urls: ["stun:stun.cloudflare.com:3478"] },
            { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:53?transport=udp", "turns:turn.cloudflare.com:5349?transport=tcp"], username: "u", credential: "c" },
          ],
        },
        { status: 201 },
      );
    }
    if (url.endsWith("/tracks/new")) {
      const tracks = (body?.tracks ?? []) as { location: string; sessionId?: string; trackName: string }[];
      if (tracks[0]?.location === "local") return Response.json({ sessionDescription: { type: "answer", sdp: "answer-sdp" }, tracks });
      return Response.json({ requiresImmediateRenegotiation: true, sessionDescription: { type: "offer", sdp: "pull-offer" }, tracks: tracks.map((t, i) => ({ ...t, mid: String(i + 1) })) });
    }
    if (url.endsWith("/tracks/close")) return Response.json({ sessionDescription: { type: "answer", sdp: "close-answer" }, tracks: [] });
    return Response.json({});
  });
  return seen;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
  await seedModule(voiceSeed);
});

/** Calls the Worker with voice set up. */
async function v(method: string, path: string, as: string, body?: unknown, extraEnv: Record<string, unknown> = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const headers: Record<string, string> = { accept: "application/json", cookie: await sessionFor(as) };
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await worker.fetch(new Request(`https://brain.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), { ...voiceEnv, ...extraEnv } as typeof env, ctx);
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
const newDevice = () => `device-${String(++deviceCount).padStart(4, "0")}-test`;

async function join(roomId: string, as: string, deviceId = newDevice(), kind: "laptop" | "phone" = "laptop"): Promise<VoiceJoinResult> {
  return vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${roomId}/join`, as, { deviceId, kind });
}

describe("Voice: not set up", () => {
  it("says so, gives Superadmins the setup guide, and refuses to join without calling Cloudflare", async () => {
    const seen = stubRealtime();
    const forSuper = (await (await call("GET", "/api/v1/voice", { as: "usr_tanvir" })).json()) as VoiceStatusInfo;
    expect(forSuper).toEqual({ configured: false, setupUrl: "docs/12-deployment/voice.md", doNotDisturb: false });
    const forMember = (await (await call("GET", "/api/v1/voice", { as: "usr_misbah" })).json()) as VoiceStatusInfo;
    expect(forMember.setupUrl).toBeNull();
    const res = await call("POST", "/api/v1/voice/rooms/lng_scriptor/join", { as: "usr_misbah", body: { deviceId: "device-off-0001", kind: "laptop" } });
    expect(res.status).toBe(409);
    expect(seen).toHaveLength(0);
  });

  it("needs every value, not only the switch", async () => {
    const res = await v("GET", "/api/v1/voice", "usr_tanvir", undefined, { TURN_KEY_API_TOKEN: undefined });
    expect(((await res.json()) as VoiceStatusInfo).configured).toBe(false);
  });

  it("refuses signed-out callers", async () => {
    expect((await call("GET", "/api/v1/voice")).status).toBe(401);
    expect((await call("POST", "/api/v1/voice/rooms/lng_scriptor/join", { body: { deviceId: "device-anon-01", kind: "laptop" } })).status).toBe(401);
  });
});

describe("Voice: joining a project's voice channel", () => {
  it("creates a Realtime session and TURN credentials, and returns a socket token", async () => {
    const seen = stubRealtime();
    const joined = await join("lng_scriptor", "usr_misbah");
    expect(joined.sessionId).toMatch(/^rt-/);
    expect(joined.socketToken).toMatch(/^\d+\./);
    expect(joined.room.kind).toBe("lounge");
    expect(joined.room.name).toBe("Scriptor");
    expect(joined.room.projectId).toBe("prj_scriptor");
    expect(joined.room.devices.map((d) => d.userId)).toEqual(["usr_misbah"]);
    // Port 53 addresses are dropped; 5349 stays.
    expect(JSON.stringify(joined.iceServers)).not.toContain(":53?");
    expect(JSON.stringify(joined.iceServers)).toContain(":5349");
    expect(seen.map((s) => s.url)).toEqual(expect.arrayContaining([`${RT}/apps/app-1/sessions/new`, `${RT}/turn/keys/turn-1/credentials/generate-ice-servers`]));
    const auth = seen.find((s) => s.url.endsWith("/sessions/new"));
    expect(auth?.method).toBe("POST");
  });

  it("lets Members of the project, Admins and Superadmins join, and refuses people outside it", async () => {
    stubRealtime();
    for (const as of ["usr_tahmina", "usr_rafi", "usr_tanvir"]) await join("lng_bangla_nlp", as);
    const res = await v("POST", "/api/v1/voice/rooms/lng_bangla_nlp/join", "usr_misbah", { deviceId: newDevice(), kind: "laptop" });
    expect(res.status).toBe(403);
  });

  it("starts a huddle in a text channel: one line when it starts, one when the last person leaves", async () => {
    stubRealtime();
    const detail = await vj<{ joinProblem: string | null; summary: VoiceRoomSummary }>("GET", "/api/v1/voice/rooms/ch_scriptor", "usr_misbah");
    expect(detail.joinProblem).toBeNull();
    expect(detail.summary.enabled).toBe(true);
    const first = newDevice();
    await join("ch_scriptor", "usr_misbah", first);
    const second = newDevice();
    await join("ch_scriptor", "usr_farhan", second);
    const lines = async () =>
      (await vj<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", "usr_misbah")).items.filter((m) => m.kind === "system").map((m) => m.text);
    expect((await lines()).filter((t) => t.endsWith("started a meeting"))).toHaveLength(1);
    expect((await lines()).find((t) => t.endsWith("started a meeting"))).toBe("Misbah Khan started a meeting");
    await vj("POST", "/api/v1/voice/rooms/ch_scriptor/leave", "usr_misbah", { deviceId: first, everywhere: true });
    await vj("POST", "/api/v1/voice/rooms/ch_scriptor/leave", "usr_farhan", { deviceId: second, everywhere: true });
    expect((await lines()).some((t) => t.startsWith("Meeting ended, "))).toBe(true);
  });

  it("keeps a project's meeting to its members, and lets a Lead or Admin invite a colleague for that meeting only", async () => {
    stubRealtime();
    // Nadia is not in Scriptor: she cannot see or join its meeting.
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/join", "usr_nadia", { deviceId: newDevice(), kind: "laptop" })).status).toBe(403);
    // Nothing to invite into until the meeting has started.
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/invite", "usr_farhan", { userId: "usr_nadia" })).status).toBe(409);
    const d1 = newDevice();
    await join("ch_scriptor", "usr_misbah", d1);
    // A plain member cannot invite; nor can someone outside the project.
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/invite", "usr_misbah", { userId: "usr_nadia" })).status).toBe(403);
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/invite", "usr_nadia", { userId: "usr_nadia" })).status).toBe(403);
    // The room says who may invite.
    expect((await vj<{ summary: VoiceRoomSummary }>("GET", "/api/v1/voice/rooms/ch_scriptor", "usr_farhan")).summary.canInvite).toBe(true);
    expect((await vj<{ summary: VoiceRoomSummary }>("GET", "/api/v1/voice/rooms/ch_scriptor", "usr_misbah")).summary.canInvite).toBe(false);
    // Bad targets.
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/invite", "usr_farhan", { userId: "usr_farhan" })).status).toBe(400);
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/invite", "usr_farhan", { userId: "usr_jamal" })).status).toBe(404);
    // The lead invites Nadia: she can join this meeting, but still cannot read the channel.
    expect(await vj("POST", "/api/v1/voice/rooms/ch_scriptor/invite", "usr_farhan", { userId: "usr_nadia" })).toEqual({ invited: true });
    expect((await v("GET", "/api/v1/conversations/ch_scriptor/messages", "usr_nadia")).status).toBe(403);
    const d2 = newDevice();
    await join("ch_scriptor", "usr_nadia", d2);
    // Someone else outside the project is still out.
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/join", "usr_ayesha", { deviceId: newDevice(), kind: "laptop" })).status).toBe(403);
    // The invite ends with the meeting.
    await vj("POST", "/api/v1/voice/rooms/ch_scriptor/leave", "usr_nadia", { deviceId: d2, everywhere: true });
    await vj("POST", "/api/v1/voice/rooms/ch_scriptor/leave", "usr_misbah", { deviceId: d1, everywhere: true });
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/join", "usr_nadia", { deviceId: newDevice(), kind: "laptop" })).status).toBe(403);
    expect(await db().select().from(schema.voiceRoomPeople).where(eq(schema.voiceRoomPeople.roomId, "ch_scriptor")).all()).toEqual([]);
  });

  it("keeps a private channel's huddle to its members", async () => {
    stubRealtime();
    expect((await v("POST", "/api/v1/voice/rooms/ch_lab_hiring/join", "usr_misbah", { deviceId: newDevice(), kind: "laptop" })).status).toBe(403);
    expect((await v("POST", "/api/v1/voice/rooms/ch_lab_hiring/join", "usr_tanvir", { deviceId: newDevice(), kind: "laptop" })).status).toBe(403);
  });

  it("keeps Superadmins out of private channels and DMs they are not in", async () => {
    stubRealtime();
    expect((await v("POST", "/api/v1/voice/rooms/ch_devops/join", "usr_tanvir", { deviceId: newDevice(), kind: "laptop" })).status).toBe(403);
    expect((await v("POST", "/api/v1/voice/rooms/dm_farhan_misbah/join", "usr_tanvir", { deviceId: newDevice(), kind: "laptop" })).status).toBe(403);
    expect((await v("GET", "/api/v1/voice/rooms/dm_farhan_misbah", "usr_tanvir")).status).toBe(403);
    await join("dm_farhan_misbah", "usr_misbah");
  });

  it("returns 404 for an unknown room and 400 for a bad device id", async () => {
    stubRealtime();
    expect((await v("POST", "/api/v1/voice/rooms/ch_nope/join", "usr_misbah", { deviceId: newDevice(), kind: "laptop" })).status).toBe(404);
    expect((await v("POST", "/api/v1/voice/rooms/lng_nope/join", "usr_misbah", { deviceId: newDevice(), kind: "laptop" })).status).toBe(404);
    expect((await v("POST", "/api/v1/voice/rooms/lng_scriptor/join", "usr_misbah", { deviceId: "x", kind: "laptop" })).status).toBe(400);
  });
});

describe("Voice: the two-device rule", () => {
  it("keeps the phone in the room with sound and microphone off when the laptop joins", async () => {
    stubRealtime();
    const phone = newDevice();
    await join("lng_ledger", "usr_karim", phone, "phone");
    const laptop = await join("lng_ledger", "usr_karim", newDevice(), "laptop");
    expect(laptop.handedOff).toEqual([phone]);
    const me = laptop.room.devices.filter((d) => d.userId === "usr_karim");
    expect(me.map((d) => [d.label, d.soundElsewhere])).toEqual([
      ["Phone", true],
      ["Laptop", false],
    ]);
    const summary = await vj<{ summary: VoiceRoomSummary }>("GET", "/api/v1/voice/rooms/lng_ledger", "usr_rafi");
    expect(summary.summary.people.find((p) => p.id === "usr_karim")?.devices).toBe(2);
  });

  it("leaves one device, or every device", async () => {
    stubRealtime();
    const a = newDevice();
    await join("lng_monsoon", "usr_nadia", a, "phone");
    await join("lng_monsoon", "usr_nadia");
    const one = await vj<{ room: VoiceRoomState }>("POST", "/api/v1/voice/rooms/lng_monsoon/leave", "usr_nadia", { deviceId: a });
    expect(one.room.devices.filter((d) => d.userId === "usr_nadia")).toHaveLength(1);
    const all = await vj<{ room: VoiceRoomState }>("POST", "/api/v1/voice/rooms/lng_monsoon/leave", "usr_nadia", { deviceId: a, everywhere: true });
    expect(all.room.devices.filter((d) => d.userId === "usr_nadia")).toHaveLength(0);
  });
});

describe("Voice: tracks", () => {
  it("publishes a microphone, lets someone else in the room pull it, and refuses tracks outside the room", async () => {
    const seen = stubRealtime();
    const misbah = await join("lng_scriptor", "usr_misbah");
    const published = await vj<{ answer: { sdp: string } }>("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/publish", "usr_misbah", {
      deviceId: misbah.deviceId,
      sessionId: misbah.sessionId,
      offer: { type: "offer", sdp: "v=0" },
      tracks: [{ mid: "0", name: "mic" }],
    });
    expect(published.answer.sdp).toBe("answer-sdp");
    const farhan = await join("lng_scriptor", "usr_farhan");
    const pulled = await vj<VoicePullResult>("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/pull", "usr_farhan", {
      deviceId: farhan.deviceId,
      sessionId: farhan.sessionId,
      tracks: [
        { deviceId: misbah.deviceId, name: "mic" },
        { deviceId: misbah.deviceId, name: "screen" },
      ],
    });
    expect(pulled.offer?.sdp).toBe("pull-offer");
    expect(pulled.tracks).toEqual(
      expect.arrayContaining([
        { deviceId: misbah.deviceId, name: "mic", mid: "1", problem: null },
        { deviceId: misbah.deviceId, name: "screen", mid: null, problem: "That track is not in this room." },
      ]),
    );
    const remote = seen.filter((s) => s.url.endsWith(`/sessions/${farhan.sessionId}/tracks/new`));
    expect(remote[0]?.body?.tracks).toEqual([{ location: "remote", sessionId: misbah.sessionId, trackName: "mic" }]);
    await vj("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/renegotiate", "usr_farhan", { deviceId: farhan.deviceId, sessionId: farhan.sessionId, answer: { type: "answer", sdp: "a" } });
    await vj("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/layer", "usr_farhan", { deviceId: farhan.deviceId, sessionId: farhan.sessionId, mid: "1", rid: "h" });
    const closed = await vj<{ answer: { sdp: string } | null }>("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/close", "usr_misbah", {
      deviceId: misbah.deviceId,
      sessionId: misbah.sessionId,
      mids: ["0"],
      unpublish: ["mic"],
    });
    expect(closed.answer?.sdp).toBe("close-answer");
    const room = await vj<{ room: VoiceRoomState }>("GET", "/api/v1/voice/rooms/lng_scriptor", "usr_misbah");
    expect(room.room.devices.find((d) => d.deviceId === misbah.deviceId)?.tracks).toEqual([]);
  });

  it("refuses another person's device or session", async () => {
    stubRealtime();
    const misbah = await join("lng_scriptor", "usr_misbah");
    const offer = { type: "offer", sdp: "v=0" };
    expect((await v("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/publish", "usr_farhan", { deviceId: misbah.deviceId, sessionId: misbah.sessionId, offer, tracks: [{ mid: "0", name: "mic" }] })).status).toBe(409);
    expect((await v("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/publish", "usr_misbah", { deviceId: misbah.deviceId, sessionId: "rt-other", offer, tracks: [{ mid: "0", name: "mic" }] })).status).toBe(409);
    expect((await v("POST", "/api/v1/voice/rooms/lng_scriptor/tracks/publish", "usr_nadia", { deviceId: misbah.deviceId, sessionId: misbah.sessionId, offer, tracks: [{ mid: "0", name: "mic" }] })).status).toBe(403);
  });
});

describe("Voice: presence", () => {
  it("lists the voice channels the viewer can see, with who is in each, project ones first", async () => {
    stubRealtime();
    await join("lng_scriptor", "usr_imran");
    const forMisbah = await vj<{ items: VoiceChannel[] }>("GET", "/api/v1/voice/channels", "usr_misbah");
    expect(forMisbah.items.map((i) => i.id)).toEqual(["lng_ledger", "lng_scriptor", "lng_lab", "lng_solutions"]);
    const scriptor = forMisbah.items.find((i) => i.id === "lng_scriptor");
    expect(scriptor).toMatchObject({ name: "Scriptor", projectId: "prj_scriptor", projectName: "Scriptor", entityScope: "solutions", enabled: true, mode: "voice" });
    expect(scriptor?.summary.people.some((p) => p.id === "usr_imran")).toBe(true);
    expect(scriptor?.summary).toMatchObject({ roomId: "lng_scriptor", kind: "lounge", canManage: false, canModerate: false });
    const forFarhan = await vj<{ items: VoiceChannel[] }>("GET", "/api/v1/voice/channels", "usr_farhan");
    expect(forFarhan.items.map((i) => i.id)).toEqual(["lng_bangla_nlp", "lng_ledger", "lng_monsoon", "lng_scriptor", "lng_website", "lng_lab", "lng_solutions"]);
    const forNadia = await vj<{ items: VoiceChannel[] }>("GET", "/api/v1/voice/channels", "usr_nadia");
    expect(forNadia.items.some((i) => i.id === "lng_scriptor")).toBe(false);
  });

  it("shows DM calls and huddles in the chat list and leaves out conversations the viewer cannot read", async () => {
    stubRealtime();
    await join("dm_misbah_nadia", "usr_nadia");
    const forMisbah = await vj<{ items: VoiceRoomSummary[] }>("GET", "/api/v1/voice/rooms?conversationIds=ch_scriptor,ch_devops,ch_general,dm_ayesha_nadia,dm_misbah_nadia", "usr_misbah");
    expect(forMisbah.items.map((i) => i.roomId)).toEqual(expect.arrayContaining(["ch_scriptor", "ch_general", "dm_misbah_nadia"]));
    expect(forMisbah.items.map((i) => i.roomId)).not.toContain("dm_ayesha_nadia");
    expect(forMisbah.items.find((i) => i.roomId === "dm_misbah_nadia")?.people.some((p) => p.id === "usr_nadia")).toBe(true);
    await vj("POST", "/api/v1/voice/rooms/dm_misbah_nadia/leave", "usr_nadia", { deviceId: "x".repeat(8), everywhere: true });
  });
});
