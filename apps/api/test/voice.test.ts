import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { VoiceJoinResult, VoicePullResult, VoiceRoomState, VoiceRoomSummary, VoiceStatusInfo } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Voice rooms with Cloudflare Realtime mocked: a fetch stub stands in for
 * rtc.live.cloudflare.com (sessions, tracks, TURN). Nothing reaches the network.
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
    const res = await call("POST", "/api/v1/voice/rooms/ch_scriptor/join", { as: "usr_misbah", body: { deviceId: "device-off-0001", kind: "laptop" } });
    expect(res.status).toBe(409);
    expect(seen).toHaveLength(0);
  });

  it("needs every value, not only the switch", async () => {
    const res = await v("GET", "/api/v1/voice", "usr_tanvir", undefined, { TURN_KEY_API_TOKEN: undefined });
    expect(((await res.json()) as VoiceStatusInfo).configured).toBe(false);
  });

  it("refuses signed-out callers", async () => {
    expect((await call("GET", "/api/v1/voice")).status).toBe(401);
    expect((await call("POST", "/api/v1/voice/rooms/ch_scriptor/join", { body: { deviceId: "device-anon-01", kind: "laptop" } })).status).toBe(401);
  });
});

describe("Voice: joining a project room", () => {
  it("creates a Realtime session and TURN credentials, and returns a socket token", async () => {
    const seen = stubRealtime();
    const joined = await join("ch_scriptor", "usr_misbah");
    expect(joined.sessionId).toMatch(/^rt-/);
    expect(joined.socketToken).toMatch(/^\d+\./);
    expect(joined.room.kind).toBe("channel");
    expect(joined.room.name).toBe("scriptor");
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
    for (const as of ["usr_tahmina", "usr_rafi", "usr_tanvir"]) await join("ch_bangla_nlp", as);
    const res = await v("POST", "/api/v1/voice/rooms/ch_bangla_nlp/join", "usr_misbah", { deviceId: newDevice(), kind: "laptop" });
    expect(res.status).toBe(403);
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
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/join", "usr_misbah", { deviceId: "x", kind: "laptop" })).status).toBe(400);
  });
});

describe("Voice: the two-device rule", () => {
  it("keeps the phone in the room with sound and microphone off when the laptop joins", async () => {
    stubRealtime();
    const phone = newDevice();
    await join("ch_ledger", "usr_karim", phone, "phone");
    const laptop = await join("ch_ledger", "usr_karim", newDevice(), "laptop");
    expect(laptop.handedOff).toEqual([phone]);
    const me = laptop.room.devices.filter((d) => d.userId === "usr_karim");
    expect(me.map((d) => [d.label, d.soundElsewhere])).toEqual([
      ["Phone", true],
      ["Laptop", false],
    ]);
    const summary = await vj<{ summary: VoiceRoomSummary }>("GET", "/api/v1/voice/rooms/ch_ledger", "usr_rafi");
    expect(summary.summary.people.find((p) => p.id === "usr_karim")?.devices).toBe(2);
  });

  it("leaves one device, or every device", async () => {
    stubRealtime();
    const a = newDevice();
    await join("ch_monsoon", "usr_nadia", a, "phone");
    await join("ch_monsoon", "usr_nadia");
    const one = await vj<{ room: VoiceRoomState }>("POST", "/api/v1/voice/rooms/ch_monsoon/leave", "usr_nadia", { deviceId: a });
    expect(one.room.devices.filter((d) => d.userId === "usr_nadia")).toHaveLength(1);
    const all = await vj<{ room: VoiceRoomState }>("POST", "/api/v1/voice/rooms/ch_monsoon/leave", "usr_nadia", { deviceId: a, everywhere: true });
    expect(all.room.devices.filter((d) => d.userId === "usr_nadia")).toHaveLength(0);
  });
});

describe("Voice: tracks", () => {
  it("publishes a microphone, lets someone else in the room pull it, and refuses tracks outside the room", async () => {
    const seen = stubRealtime();
    const misbah = await join("ch_scriptor", "usr_misbah");
    const published = await vj<{ answer: { sdp: string } }>("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/publish", "usr_misbah", {
      deviceId: misbah.deviceId,
      sessionId: misbah.sessionId,
      offer: { type: "offer", sdp: "v=0" },
      tracks: [{ mid: "0", name: "mic" }],
    });
    expect(published.answer.sdp).toBe("answer-sdp");
    const farhan = await join("ch_scriptor", "usr_farhan");
    const pulled = await vj<VoicePullResult>("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/pull", "usr_farhan", {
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
    await vj("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/renegotiate", "usr_farhan", { deviceId: farhan.deviceId, sessionId: farhan.sessionId, answer: { type: "answer", sdp: "a" } });
    await vj("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/layer", "usr_farhan", { deviceId: farhan.deviceId, sessionId: farhan.sessionId, mid: "1", rid: "h" });
    const closed = await vj<{ answer: { sdp: string } | null }>("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/close", "usr_misbah", {
      deviceId: misbah.deviceId,
      sessionId: misbah.sessionId,
      mids: ["0"],
      unpublish: ["mic"],
    });
    expect(closed.answer?.sdp).toBe("close-answer");
    const room = await vj<{ room: VoiceRoomState }>("GET", "/api/v1/voice/rooms/ch_scriptor", "usr_misbah");
    expect(room.room.devices.find((d) => d.deviceId === misbah.deviceId)?.tracks).toEqual([]);
  });

  it("refuses another person's device or session", async () => {
    stubRealtime();
    const misbah = await join("ch_scriptor", "usr_misbah");
    const offer = { type: "offer", sdp: "v=0" };
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/publish", "usr_farhan", { deviceId: misbah.deviceId, sessionId: misbah.sessionId, offer, tracks: [{ mid: "0", name: "mic" }] })).status).toBe(409);
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/publish", "usr_misbah", { deviceId: misbah.deviceId, sessionId: "rt-other", offer, tracks: [{ mid: "0", name: "mic" }] })).status).toBe(409);
    expect((await v("POST", "/api/v1/voice/rooms/ch_scriptor/tracks/publish", "usr_nadia", { deviceId: misbah.deviceId, sessionId: misbah.sessionId, offer, tracks: [{ mid: "0", name: "mic" }] })).status).toBe(403);
  });
});

describe("Voice: presence in the chat list", () => {
  it("shows who is in each readable room without joining, and leaves out rooms the viewer cannot read", async () => {
    stubRealtime();
    await join("ch_scriptor", "usr_imran");
    const forMisbah = await vj<{ items: VoiceRoomSummary[] }>("GET", "/api/v1/voice/rooms?conversationIds=ch_scriptor,ch_devops,ch_general,dm_ayesha_nadia", "usr_misbah");
    expect(forMisbah.items.map((i) => i.roomId).sort()).toEqual(["ch_devops", "ch_general", "ch_scriptor"]);
    const scriptor = forMisbah.items.find((i) => i.roomId === "ch_scriptor");
    expect(scriptor?.people.some((p) => p.id === "usr_imran")).toBe(true);
    expect(scriptor).toMatchObject({ enabled: true, canManage: false, canModerate: false });
    expect(forMisbah.items.find((i) => i.roomId === "ch_general")?.enabled).toBe(false);
    const forNadia = await vj<{ items: VoiceRoomSummary[] }>("GET", "/api/v1/voice/rooms?conversationIds=ch_scriptor", "usr_nadia");
    expect(forNadia.items).toEqual([]);
  });
});
