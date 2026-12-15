import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { GuestJoinResult, GuestMeeting, GuestMeetingInfo, GuestWaiting, VoiceJoinResult } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { seed as voiceSeed } from "../src/modules/voice/seed";
import { db, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Guest meetings (decision 0021) with Cloudflare Realtime mocked. People: usr_misbah and usr_nadia are Members,
 * usr_farhan an Admin, usr_tanvir a Superadmin. A guest has no account: only a token.
 */

const voiceEnv = { ...env, VOICE_ENABLED: "true", REALTIME_APP_ID: "app-1", REALTIME_APP_TOKEN: "app-token", TURN_KEY_ID: "turn-1", TURN_KEY_API_TOKEN: "turn-token" };
let sessions = 0;

function stubRealtime(): void {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/sessions/new")) return Response.json({ sessionId: `gt-${++sessions}` }, { status: 201 });
    if (url.includes("/generate-ice-servers")) return Response.json({ iceServers: [{ urls: ["stun:stun.cloudflare.com:3478"] }] }, { status: 201 });
    return Response.json({});
  });
}

afterEach(() => vi.unstubAllGlobals());

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
  await seedModule(voiceSeed);
});

interface As {
  user?: string;
  guest?: string;
}

async function v(method: string, path: string, who: As, body?: unknown): Promise<Response> {
  const ctx = createExecutionContext();
  const headers: Record<string, string> = { accept: "application/json" };
  if (who.user) headers.cookie = await sessionFor(who.user);
  if (who.guest) headers["x-guest-token"] = who.guest;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await worker.fetch(new Request(`https://brain.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), voiceEnv as typeof env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

async function vj<T>(method: string, path: string, who: As, body?: unknown, status = 200): Promise<T> {
  const res = await v(method, path, who, body);
  const data = await res.json().catch(() => null);
  if (res.status !== status) throw new Error(`${method} ${path} -> ${res.status}, expected ${status}: ${JSON.stringify(data)}`);
  return data as T;
}

let n = 0;
const device = () => `guest-device-${String(++n).padStart(4, "0")}`;
const code = (m: GuestMeeting) => new URL(m.joinUrl).searchParams.get("c") ?? "";

function create(as: string, extra: Record<string, unknown> = {}): Promise<GuestMeeting> {
  return vj<GuestMeeting>("POST", "/api/v1/guest-meetings", { user: as }, { title: "Client call", password: "open-sesame", ...extra }, 201);
}

function enter(m: GuestMeeting, name = "Guest One", password: string | undefined = "open-sesame", guestToken?: string): Promise<Response> {
  return v("POST", "/api/v1/guest-meetings/join", {}, { code: code(m), name, ...(password !== undefined ? { password } : {}), ...(guestToken ? { guestToken } : {}) });
}

async function admitted(m: GuestMeeting, name = "Guest One"): Promise<GuestJoinResult> {
  return (await (await enter(m, name)).json()) as GuestJoinResult;
}

describe("Guest meetings: creating", () => {
  it("needs a signed-in person; any staff account can host", async () => {
    expect((await v("POST", "/api/v1/guest-meetings", {}, { title: "x" })).status).toBe(401);
    const m = await create("usr_misbah");
    expect(m.state).toBe("live");
    expect(m.hostId).toBe("usr_misbah");
    expect(m.password).toBe("open-sesame");
    expect(m.joinUrl).toMatch(/\/join\/\?c=[A-Za-z0-9_-]{30,}$/);
  });

  it("keeps the password out of the database in the clear", async () => {
    const m = await create("usr_misbah");
    const row = await db().select().from(schema.guestMeetings).where(eq(schema.guestMeetings.id, m.id)).get();
    expect(row?.passwordEnc).toBeTruthy();
    expect(row?.passwordEnc).not.toContain("open-sesame");
  });

  it("rejects an end time that has passed or comes before the start, and a short password", async () => {
    const past = Date.now() - 60_000;
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_misbah" }, { title: "x", endsAt: past })).status).toBe(400);
    const soon = Date.now() + 3_600_000;
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_misbah" }, { title: "x", startsAt: soon, endsAt: soon - 1000 })).status).toBe(400);
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_misbah" }, { title: "x", password: "abc" })).status).toBe(400);
  });

  it("lists the host's own meetings; a Superadmin sees all; other members see none of them", async () => {
    const m = await create("usr_misbah", { title: "Only mine" });
    const mine = await vj<{ items: GuestMeeting[] }>("GET", "/api/v1/guest-meetings", { user: "usr_misbah" });
    expect(mine.items.some((i) => i.id === m.id)).toBe(true);
    const nadia = await vj<{ items: GuestMeeting[] }>("GET", "/api/v1/guest-meetings", { user: "usr_nadia" });
    expect(nadia.items.some((i) => i.id === m.id)).toBe(false);
    const boss = await vj<{ items: GuestMeeting[] }>("GET", "/api/v1/guest-meetings", { user: "usr_tanvir" });
    expect(boss.items.some((i) => i.id === m.id)).toBe(true);
    expect((await v("GET", `/api/v1/guest-meetings/${m.id}`, { user: "usr_nadia" })).status).toBe(404);
  });
});

describe("Guest meetings: the public page", () => {
  it("shows the title and whether a password is needed, without signing in", async () => {
    const m = await create("usr_misbah", { title: "Roadmap review", password: null });
    const info = await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {});
    expect(info).toMatchObject({ title: "Roadmap review", needsPassword: false, accessMode: "anyone", state: "open" });
    expect(JSON.stringify(info)).not.toContain("usr_misbah");
  });

  it("does not know a made-up code", async () => {
    expect((await v("GET", `/api/v1/guest-meetings/info?code=${"a".repeat(32)}`, {})).status).toBe(404);
    expect((await v("GET", "/api/v1/guest-meetings/info?code=short", {})).status).toBe(400);
  });

  it("says a meeting has ended once its end time has passed, and refuses to let anyone in", async () => {
    const m = await create("usr_misbah", { endsAt: Date.now() + 3_600_000 });
    await db().update(schema.guestMeetings).set({ endsAt: Date.now() - 1000 }).where(eq(schema.guestMeetings.id, m.id));
    expect((await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {})).state).toBe("ended");
    expect((await enter(m)).status).toBe(409);
  });

  it("is not open before the early window, and opens ten minutes ahead of the start", async () => {
    const later = await create("usr_misbah", { startsAt: Date.now() + 3 * 3_600_000 });
    expect(later.state).toBe("upcoming");
    expect((await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(later)}`, {})).state).toBe("early");
    expect((await enter(later)).status).toBe(409);
    const soon = await create("usr_misbah", { startsAt: Date.now() + 5 * 60_000 });
    expect((await enter(soon)).status).toBe(200);
  });
});

describe("Guest meetings: joining with a password", () => {
  it("refuses a wrong password and lets the right one in with a token", async () => {
    const m = await create("usr_misbah");
    expect((await enter(m, "Guest One", "nope")).status).toBe(403);
    expect((await enter(m, "Guest One", "")).status).toBe(403);
    const ok = await admitted(m);
    expect(ok).toMatchObject({ status: "admitted", name: "Guest One", roomId: m.id });
    expect(ok.guestId).toMatch(/^gst_/);
    expect(ok.guestToken).toContain(".");
  });

  it("needs a name", async () => {
    const m = await create("usr_misbah");
    expect((await enter(m, "   ")).status).toBe(400);
  });

  it("needs no password when none was set", async () => {
    const m = await create("usr_misbah", { password: null });
    expect((await enter(m, "Guest", undefined)).status).toBe(200);
  });

  it("locks out guessing after a few wrong passwords", async () => {
    const m = await create("usr_misbah");
    let last = 0;
    for (let i = 0; i < 10; i++) last = (await enter(m, "Guesser", `wrong-${i}`)).status;
    expect(last).toBe(429);
    // Even the right password waits while locked.
    expect((await enter(m)).status).toBe(429);
  });
});

describe("Guest meetings: the room", () => {
  it("lets a guest and the host into the same room, and nowhere else", async () => {
    stubRealtime();
    const m = await create("usr_misbah");
    const guest = await admitted(m);
    const g = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" });
    expect(g.room.kind).toBe("guest");
    expect(g.room.people.map((p) => p.id)).toEqual([guest.guestId]);
    expect(g.socketToken).toContain(".");
    const h = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_misbah" }, { deviceId: device(), kind: "laptop" });
    expect(h.room.people.map((p) => p.name)).toContain("Guest One");
    // The token opens no other room, and an anonymous call opens none.
    expect((await v("POST", "/api/v1/voice/rooms/lng_scriptor/join", { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(401);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, {}, { deviceId: device(), kind: "laptop" })).status).toBe(401);
    // A token for one meeting does not open another.
    const other = await create("usr_misbah", { title: "Other" });
    expect((await v("POST", `/api/v1/voice/rooms/${other.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
  });

  it("refuses a forged or tampered token", async () => {
    stubRealtime();
    const m = await create("usr_misbah");
    const guest = await admitted(m);
    const [body, sig] = guest.guestToken.split(".");
    const forged = `${body}x.${sig}`;
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: forged }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
  });

  it("is full at the limit, but someone already in may add a device", async () => {
    stubRealtime();
    const m = await create("usr_misbah", { maxPeople: 2 });
    const a = await admitted(m, "A");
    const b = await admitted(m, "B");
    const c = await admitted(m, "C");
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: a.guestToken }, { deviceId: device(), kind: "laptop" });
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: b.guestToken }, { deviceId: device(), kind: "laptop" });
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: c.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(409);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: a.guestToken }, { deviceId: device(), kind: "phone" })).status).toBe(200);
  });

  it("joins guests muted when the host asked for it", async () => {
    stubRealtime();
    const m = await create("usr_misbah", { joinMuted: true });
    const guest = await admitted(m);
    const g = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop", muted: false });
    expect(g.room.devices[0]?.muted).toBe(true);
  });

  it("lets the host mute and remove a guest; a guest and other members cannot", async () => {
    stubRealtime();
    const m = await create("usr_misbah");
    const guest = await admitted(m);
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" });
    const host = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_misbah" }, { deviceId: device(), kind: "laptop" });
    expect(host.room.people).toHaveLength(2);
    const body = { action: "mute", userId: guest.guestId };
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { guest: guest.guestToken }, body)).status).toBe(403);
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_nadia" }, { deviceId: device(), kind: "laptop" });
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { user: "usr_nadia" }, body)).status).toBe(403);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { user: "usr_misbah" }, body)).status).toBe(200);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { user: "usr_misbah" }, { action: "disconnect", userId: guest.guestId })).status).toBe(200);
  });
});

describe("Guest meetings: the waiting room", () => {
  it("makes guests wait until the host admits them", async () => {
    stubRealtime();
    const m = await create("usr_misbah", { accessMode: "approval" });
    const first = (await (await enter(m, "Pat")).json()) as GuestJoinResult;
    expect(first.status).toBe("waiting");
    // Waiting is not enough to use the room.
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: first.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
    // Polling again keeps the same guest and place.
    const again = (await (await enter(m, "Pat", undefined, first.guestToken)).json()) as GuestJoinResult;
    expect(again).toMatchObject({ status: "waiting", guestId: first.guestId });
    const list = await vj<{ items: GuestWaiting[] }>("GET", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_misbah" });
    expect(list.items.map((w) => w.name)).toEqual(["Pat"]);
    // Only the host (or a Superadmin) sees and decides.
    expect((await v("GET", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_nadia" })).status).toBe(404);
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_nadia" }, { guestId: first.guestId, decision: "admit" })).status).toBe(404);
    await vj("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_misbah" }, { guestId: first.guestId, decision: "admit" });
    const now = (await (await enter(m, "Pat", undefined, first.guestToken)).json()) as GuestJoinResult;
    expect(now.status).toBe("admitted");
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: now.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(200);
    // The old waiting token stays useless.
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: first.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
  });

  it("turns a guest away", async () => {
    const m = await create("usr_misbah", { accessMode: "approval" });
    const first = (await (await enter(m, "Sam")).json()) as GuestJoinResult;
    await vj("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_tanvir" }, { guestId: first.guestId, decision: "deny" });
    const after = (await (await enter(m, "Sam", undefined, first.guestToken)).json()) as GuestJoinResult;
    expect(after.status).toBe("denied");
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_misbah" }, { guestId: first.guestId, decision: "admit" })).status).toBe(404);
  });
});

describe("Guest meetings: ending", () => {
  it("lets the host end it for everyone; the link then says it ended and the room closes", async () => {
    stubRealtime();
    const m = await create("usr_misbah");
    const guest = await admitted(m);
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" });
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_nadia" })).status).toBe(404);
    await vj("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_misbah" });
    expect((await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {})).state).toBe("ended");
    expect((await enter(m)).status).toBe(409);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_misbah" })).status).toBe(409);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, m.id)).all();
    expect(audit.map((a) => a.action).sort()).toEqual(["guest_meeting.created", "guest_meeting.ended"]);
  });

  it("lets a Superadmin end another person's meeting", async () => {
    const m = await create("usr_misbah");
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_tanvir" })).status).toBe(200);
  });
});
