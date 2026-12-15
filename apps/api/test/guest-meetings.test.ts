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
 * Guest meetings (decision 0021) with Cloudflare Realtime mocked. People: usr_nadia is a Member,
 * usr_farhan and usr_rafi are Admins, usr_tanvir a Superadmin. A guest has no account: only a token.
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
  it("is for Admins and Superadmins only: a member is refused", async () => {
    const body = { title: "Client call", password: "open-sesame", accessMode: "anyone", maxPeople: 10, guestChat: true, joinMuted: false };
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_nadia" }, body)).status).toBe(403);
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_rafi" }, body)).status).toBe(201);
  });

  it("needs a signed-in person; an Admin hosts", async () => {
    expect((await v("POST", "/api/v1/guest-meetings", {}, { title: "x" })).status).toBe(401);
    const m = await create("usr_farhan");
    expect(m.state).toBe("live");
    expect(m.hostId).toBe("usr_farhan");
    expect(m.password).toBe("open-sesame");
    expect(m.joinUrl).toMatch(/\/join\/\?c=[A-Za-z0-9_-]{30,}$/);
  });

  it("keeps the password out of the database in the clear", async () => {
    const m = await create("usr_farhan");
    const row = await db().select().from(schema.guestMeetings).where(eq(schema.guestMeetings.id, m.id)).get();
    expect(row?.passwordEnc).toBeTruthy();
    expect(row?.passwordEnc).not.toContain("open-sesame");
  });

  it("rejects an end time that has passed or comes before the start, and a short password", async () => {
    const past = Date.now() - 60_000;
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_farhan" }, { title: "x", endsAt: past })).status).toBe(400);
    const soon = Date.now() + 3_600_000;
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_farhan" }, { title: "x", startsAt: soon, endsAt: soon - 1000 })).status).toBe(400);
    expect((await v("POST", "/api/v1/guest-meetings", { user: "usr_farhan" }, { title: "x", password: "abc" })).status).toBe(400);
  });

  it("lists the host's own meetings; a Superadmin sees all; other members see none of them", async () => {
    const m = await create("usr_farhan", { title: "Only mine" });
    const mine = await vj<{ items: GuestMeeting[] }>("GET", "/api/v1/guest-meetings", { user: "usr_farhan" });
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
    const m = await create("usr_farhan", { title: "Roadmap review", password: null });
    const info = await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {});
    expect(info).toMatchObject({ title: "Roadmap review", needsPassword: false, accessMode: "anyone", state: "open" });
    expect(JSON.stringify(info)).not.toContain("usr_farhan");
  });

  it("does not know a made-up code", async () => {
    expect((await v("GET", `/api/v1/guest-meetings/info?code=${"a".repeat(32)}`, {})).status).toBe(404);
    expect((await v("GET", "/api/v1/guest-meetings/info?code=short", {})).status).toBe(400);
  });

  it("says a meeting has ended once its end time has passed, and refuses to let anyone in", async () => {
    const m = await create("usr_farhan", { endsAt: Date.now() + 3_600_000 });
    await db().update(schema.guestMeetings).set({ endsAt: Date.now() - 1000 }).where(eq(schema.guestMeetings.id, m.id));
    expect((await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {})).state).toBe("ended");
    expect((await enter(m)).status).toBe(409);
  });

  it("is not open before the early window, and opens ten minutes ahead of the start", async () => {
    const later = await create("usr_farhan", { startsAt: Date.now() + 3 * 3_600_000 });
    expect(later.state).toBe("upcoming");
    expect((await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(later)}`, {})).state).toBe("early");
    expect((await enter(later)).status).toBe(409);
    const soon = await create("usr_farhan", { startsAt: Date.now() + 5 * 60_000 });
    expect((await enter(soon)).status).toBe(200);
  });
});

describe("Guest meetings: joining with a password", () => {
  it("refuses a wrong password and lets the right one in with a token", async () => {
    const m = await create("usr_farhan");
    expect((await enter(m, "Guest One", "nope")).status).toBe(403);
    expect((await enter(m, "Guest One", "")).status).toBe(403);
    const ok = await admitted(m);
    expect(ok).toMatchObject({ status: "admitted", name: "Guest One", roomId: m.id });
    expect(ok.guestId).toMatch(/^gst_/);
    expect(ok.guestToken).toContain(".");
  });

  it("needs a name", async () => {
    const m = await create("usr_farhan");
    expect((await enter(m, "   ")).status).toBe(400);
  });

  it("needs no password when none was set", async () => {
    const m = await create("usr_farhan", { password: null });
    expect((await enter(m, "Guest", undefined)).status).toBe(200);
  });

  it("locks out guessing after a few wrong passwords", async () => {
    const m = await create("usr_farhan");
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
    const m = await create("usr_farhan");
    const guest = await admitted(m);
    const g = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" });
    expect(g.room.kind).toBe("guest");
    expect(g.room.people.map((p) => p.id)).toEqual([guest.guestId]);
    expect(g.socketToken).toContain(".");
    const h = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_farhan" }, { deviceId: device(), kind: "laptop" });
    expect(h.room.people.map((p) => p.name)).toContain("Guest One");
    // The token opens no other room, and an anonymous call opens none.
    expect((await v("POST", "/api/v1/voice/rooms/lng_scriptor/join", { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(401);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, {}, { deviceId: device(), kind: "laptop" })).status).toBe(401);
    // A token for one meeting does not open another.
    const other = await create("usr_farhan", { title: "Other" });
    expect((await v("POST", `/api/v1/voice/rooms/${other.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
  });

  it("refuses a forged or tampered token", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const guest = await admitted(m);
    const [body, sig] = guest.guestToken.split(".");
    const forged = `${body}x.${sig}`;
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: forged }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
  });

  it("is full at the limit, but someone already in may add a device", async () => {
    stubRealtime();
    const m = await create("usr_farhan", { maxPeople: 2 });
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
    const m = await create("usr_farhan", { joinMuted: true });
    const guest = await admitted(m);
    const g = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop", muted: false });
    expect(g.room.devices[0]?.muted).toBe(true);
  });

  it("lets the host mute and remove a guest; a guest and other members cannot", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const guest = await admitted(m);
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" });
    const host = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_farhan" }, { deviceId: device(), kind: "laptop" });
    expect(host.room.people).toHaveLength(2);
    const body = { action: "mute", userId: guest.guestId };
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { guest: guest.guestToken }, body)).status).toBe(403);
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_nadia" }, { deviceId: device(), kind: "laptop" });
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { user: "usr_nadia" }, body)).status).toBe(403);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { user: "usr_farhan" }, body)).status).toBe(200);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { user: "usr_farhan" }, { action: "disconnect", userId: guest.guestId })).status).toBe(200);
  });
});

describe("Guest meetings: the waiting room", () => {
  it("makes guests wait until the host admits them", async () => {
    stubRealtime();
    const m = await create("usr_farhan", { accessMode: "approval" });
    const first = (await (await enter(m, "Pat")).json()) as GuestJoinResult;
    expect(first.status).toBe("waiting");
    // Waiting is not enough to use the room.
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: first.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
    // Polling again keeps the same guest and place.
    const again = (await (await enter(m, "Pat", undefined, first.guestToken)).json()) as GuestJoinResult;
    expect(again).toMatchObject({ status: "waiting", guestId: first.guestId });
    const list = await vj<{ items: GuestWaiting[] }>("GET", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_farhan" });
    expect(list.items.map((w) => w.name)).toEqual(["Pat"]);
    // Only the host (or a Superadmin) sees and decides.
    expect((await v("GET", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_nadia" })).status).toBe(404);
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_nadia" }, { guestId: first.guestId, decision: "admit" })).status).toBe(404);
    await vj("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_farhan" }, { guestId: first.guestId, decision: "admit" });
    const now = (await (await enter(m, "Pat", undefined, first.guestToken)).json()) as GuestJoinResult;
    expect(now.status).toBe("admitted");
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: now.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(200);
    // The old waiting token stays useless.
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: first.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
  });

  it("turns a guest away", async () => {
    const m = await create("usr_farhan", { accessMode: "approval" });
    const first = (await (await enter(m, "Sam")).json()) as GuestJoinResult;
    await vj("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_tanvir" }, { guestId: first.guestId, decision: "deny" });
    const after = (await (await enter(m, "Sam", undefined, first.guestToken)).json()) as GuestJoinResult;
    expect(after.status).toBe("denied");
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/waiting`, { user: "usr_farhan" }, { guestId: first.guestId, decision: "admit" })).status).toBe(404);
  });
});

describe("Guest meetings: ending", () => {
  it("lets the host end it for everyone; the link then says it ended and the room closes", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const guest = await admitted(m);
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" });
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_nadia" })).status).toBe(404);
    await vj("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_farhan" });
    expect((await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {})).state).toBe("ended");
    expect((await enter(m)).status).toBe(409);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: guest.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_farhan" })).status).toBe(409);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, m.id)).all();
    expect(audit.map((a) => a.action).sort()).toEqual(["guest_meeting.created", "guest_meeting.ended"]);
  });

  it("deletes a meeting: host or Superadmin only, the link stops working, and it is audited", async () => {
    const m = await create("usr_farhan");
    const path = `/api/v1/guest-meetings/${m.id}`;
    expect((await v("DELETE", path, { user: "usr_nadia" })).status).toBe(404);
    expect((await v("DELETE", path, { user: "usr_rafi" })).status).toBe(404);
    expect((await v("DELETE", path, { user: "usr_farhan" })).status).toBe(200);
    expect((await v("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {})).status).toBe(404);
    const mine = await vj<{ items: GuestMeeting[] }>("GET", "/api/v1/guest-meetings", { user: "usr_farhan" });
    expect(mine.items.some((x) => x.id === m.id)).toBe(false);
    expect((await v("DELETE", path, { user: "usr_farhan" })).status).toBe(404);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, m.id)).all();
    expect(audit.map((a) => a.action)).toContain("guest_meeting.deleted");
    const other = await create("usr_farhan");
    expect((await v("DELETE", `/api/v1/guest-meetings/${other.id}`, { user: "usr_tanvir" })).status).toBe(200);
  });

  it("lets a Superadmin end another person's meeting", async () => {
    const m = await create("usr_farhan");
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/end`, { user: "usr_tanvir" })).status).toBe(200);
  });
});

describe("Guest meetings: host controls", () => {
  const ctl = (m: GuestMeeting, who: As, body: unknown) => v("POST", `/api/v1/guest-meetings/${m.id}/controls`, who, body);

  async function inRoom(m: GuestMeeting, name: string) {
    const g = await admitted(m, name);
    const j = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: g.guestToken }, { deviceId: device(), kind: "laptop" });
    return { g, j };
  }

  it("lets only the host and Superadmins run the controls; guests and other members cannot", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const { g } = await inRoom(m, "Pat");
    expect((await ctl(m, { guest: g.guestToken }, { action: "lock", on: true })).status).toBe(403);
    expect((await ctl(m, { user: "usr_nadia" }, { action: "lock", on: true })).status).toBe(404);
    expect((await ctl(m, {}, { action: "lock", on: true })).status).toBe(401);
    expect((await ctl(m, { user: "usr_tanvir" }, { action: "lock", on: true })).status).toBe(200);
  });

  it("locks the meeting to new guests but lets a guest with a token back in", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const first = await admitted(m, "Early");
    await ctl(m, { user: "usr_farhan" }, { action: "lock", on: true });
    expect((await enter(m, "Late")).status).toBe(409);
    expect((await enter(m, "Early", undefined, first.guestToken)).status).toBe(200);
    await ctl(m, { user: "usr_farhan" }, { action: "lock", on: false });
    expect((await enter(m, "Late")).status).toBe(200);
  });

  it("mutes everyone but the host", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    await inRoom(m, "A");
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_farhan" }, { deviceId: device(), kind: "laptop" });
    const res = await vj<{ room: { devices: { userId: string; muted: boolean }[] } }>("POST", `/api/v1/guest-meetings/${m.id}/controls`, { user: "usr_farhan" }, { action: "mute_all" });
    expect(res.room.devices.find((d) => d.userId === "usr_farhan")?.muted).toBe(false);
    expect(res.room.devices.filter((d) => d.userId.startsWith("gst_")).every((d) => d.muted)).toBe(true);
  });

  it("makes a co-host, who can then mute and remove people but not make more co-hosts", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const a = await inRoom(m, "Ann");
    const b = await inRoom(m, "Bo");
    expect((await ctl(m, { user: "usr_farhan" }, { action: "cohost", userId: a.g.guestId, on: true })).status).toBe(200);
    expect((await ctl(m, { guest: a.g.guestToken }, { action: "cohost", userId: b.g.guestId, on: true })).status).toBe(403);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { guest: a.g.guestToken }, { action: "mute", userId: b.g.guestId })).status).toBe(200);
    expect((await ctl(m, { guest: a.g.guestToken }, { action: "mute_all" })).status).toBe(200);
    // Nobody can moderate the host.
    await vj("POST", `/api/v1/voice/rooms/${m.id}/join`, { user: "usr_farhan" }, { deviceId: device(), kind: "laptop" });
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { guest: a.g.guestToken }, { action: "disconnect", userId: "usr_farhan" })).status).toBe(403);
    // Taking the role away takes the power away.
    await ctl(m, { user: "usr_farhan" }, { action: "cohost", userId: a.g.guestId, on: false });
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/moderation`, { guest: a.g.guestToken }, { action: "mute", userId: b.g.guestId })).status).toBe(403);
  });

  it("removes and blocks a guest: their token no longer joins or waits", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const a = await inRoom(m, "Ann");
    expect((await ctl(m, { user: "usr_farhan" }, { action: "block", userId: a.g.guestId })).status).toBe(200);
    expect((await v("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: a.g.guestToken }, { deviceId: device(), kind: "laptop" })).status).toBe(403);
    const again = (await (await enter(m, "Ann", undefined, a.g.guestToken)).json()) as GuestJoinResult;
    expect(again.status).toBe("denied");
  });

  it("turns off screen sharing, guest cameras and chat for the people the host chooses", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const a = await inRoom(m, "Ann");
    await ctl(m, { user: "usr_farhan" }, { action: "switch", name: "share", allowed: false });
    await ctl(m, { user: "usr_farhan" }, { action: "switch", name: "guestCams", allowed: false });
    const publish = (tracks: string[]) =>
      v("POST", `/api/v1/voice/rooms/${m.id}/tracks/publish`, { guest: a.g.guestToken }, { deviceId: a.j.deviceId, sessionId: a.j.sessionId, offer: { type: "offer", sdp: "x" }, tracks: tracks.map((name, i) => ({ mid: String(i), name })) });
    expect((await publish(["screen"])).status).toBe(403);
    expect((await publish(["camera"])).status).toBe(403);
    expect((await publish(["mic"])).status).not.toBe(403);
    const room = await vj<{ room: { guest: { shareHostOnly: boolean; guestCamsOff: boolean; chatOff: boolean } } }>("POST", `/api/v1/guest-meetings/${m.id}/controls`, { user: "usr_farhan" }, { action: "switch", name: "chat", allowed: false });
    expect(room.room.guest).toMatchObject({ shareHostOnly: true, guestCamsOff: true, chatOff: true });
  });

  it("spotlights someone in the room and rejects someone who is not", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    const a = await inRoom(m, "Ann");
    const res = await vj<{ room: { guest: { spotlightId: string | null } } }>("POST", `/api/v1/guest-meetings/${m.id}/controls`, { user: "usr_farhan" }, { action: "spotlight", userId: a.g.guestId });
    expect(res.room.guest.spotlightId).toBe(a.g.guestId);
    expect((await ctl(m, { user: "usr_farhan" }, { action: "spotlight", userId: "gst_nobody" })).status).toBe(404);
  });

  it("admits every waiting guest at once", async () => {
    const m = await create("usr_farhan", { accessMode: "approval" });
    const a = (await (await enter(m, "Ann")).json()) as GuestJoinResult;
    const b = (await (await enter(m, "Bo")).json()) as GuestJoinResult;
    await ctl(m, { user: "usr_farhan" }, { action: "admit_all" });
    expect(((await (await enter(m, "Ann", undefined, a.guestToken)).json()) as GuestJoinResult).status).toBe("admitted");
    expect(((await (await enter(m, "Bo", undefined, b.guestToken)).json()) as GuestJoinResult).status).toBe("admitted");
  });

  it("audits staff control changes", async () => {
    stubRealtime();
    const m = await create("usr_farhan");
    await ctl(m, { user: "usr_farhan" }, { action: "lock", on: true });
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, m.id)).all();
    expect(audit.map((x) => x.action)).toContain("guest_meeting.controls_changed");
  });
});

describe("Guest meetings: link, password, invite and usage", () => {
  it("gives the room id in the public info", async () => {
    const m = await create("usr_farhan");
    const info = await vj<GuestMeetingInfo>("GET", `/api/v1/guest-meetings/info?code=${code(m)}`, {});
    expect(info.id).toBe(m.id);
    expect(info.turnstileSiteKey).toBeNull();
  });

  it("changes the password, and a new link stops the old one", async () => {
    const m = await create("usr_farhan");
    expect((await v("PATCH", `/api/v1/guest-meetings/${m.id}`, { user: "usr_nadia" }, { password: "another-1" })).status).toBe(404);
    expect((await v("PATCH", `/api/v1/guest-meetings/${m.id}`, { user: "usr_farhan" }, {})).status).toBe(400);
    const changed = await vj<GuestMeeting>("PATCH", `/api/v1/guest-meetings/${m.id}`, { user: "usr_farhan" }, { password: "another-1" });
    expect(changed.password).toBe("another-1");
    expect((await enter(m, "Guest", "open-sesame")).status).toBe(403);
    expect((await enter(m, "Guest", "another-1")).status).toBe(200);
    const renewed = await vj<GuestMeeting>("PATCH", `/api/v1/guest-meetings/${m.id}`, { user: "usr_farhan" }, { regenerateLink: true });
    expect(code(renewed)).not.toBe(code(m));
    expect((await enter(m, "Guest", "another-1")).status).toBe(404);
    expect((await enter(renewed, "Guest", "another-1")).status).toBe(200);
    const none = await vj<GuestMeeting>("PATCH", `/api/v1/guest-meetings/${m.id}`, { user: "usr_farhan" }, { password: null });
    expect(none.password).toBeNull();
  });

  it("queues invite emails for the host only, and rejects bad addresses", async () => {
    const m = await create("usr_farhan", { startsAt: Date.now() + 2 * 3_600_000 });
    const body = { emails: ["Client@Example.com", "client@example.com", "other@example.com"], includePassword: true, note: "See you then" };
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/invite`, { user: "usr_nadia" }, body)).status).toBe(404);
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/invite`, { user: "usr_farhan" }, { emails: ["nope"] })).status).toBe(400);
    expect((await v("POST", `/api/v1/guest-meetings/${m.id}/invite`, { user: "usr_farhan" }, { emails: [] })).status).toBe(400);
    expect(await vj<{ sent: number }>("POST", `/api/v1/guest-meetings/${m.id}/invite`, { user: "usr_farhan" }, body)).toEqual({ sent: 2 });
    const rows = await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "client@example.com")).all();
    const text = (rows.at(-1)?.payload as { text: string }).text;
    expect(text).toContain(code(m));
    expect(text).toContain("Password: open-sesame");
    expect(text).toContain("See you then");
    expect(text).toContain("calendar.google.com");
    // Without the password line when the host leaves it out.
    await vj("POST", `/api/v1/guest-meetings/${m.id}/invite`, { user: "usr_farhan" }, { emails: ["quiet@example.com"], includePassword: false });
    const quiet = (await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "quiet@example.com")).all())[0];
    expect((quiet?.payload as { text: string }).text).not.toContain("open-sesame");
  });

  it("shows usage to Superadmins only, and counts a meeting when its room empties", async () => {
    stubRealtime();
    expect((await v("GET", "/api/v1/guest-meetings/usage", { user: "usr_farhan" })).status).toBe(403);
    const before = await vj<{ meetings: number }>("GET", "/api/v1/guest-meetings/usage", { user: "usr_tanvir" });
    const m = await create("usr_farhan");
    const { g, j } = await (async () => {
      const g = await admitted(m, "Pat");
      const j = await vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${m.id}/join`, { guest: g.guestToken }, { deviceId: device(), kind: "laptop" });
      return { g, j };
    })();
    await vj("POST", `/api/v1/voice/rooms/${m.id}/leave`, { guest: g.guestToken }, { deviceId: j.deviceId, everywhere: true });
    const after = await vj<{ meetings: number; freeGb: number }>("GET", "/api/v1/guest-meetings/usage", { user: "usr_tanvir" });
    expect(after.meetings).toBe(before.meetings + 1);
    expect(after.freeGb).toBe(1000);
  });

  it("asks for Turnstile when it is switched on", async () => {
    const m = await create("usr_farhan");
    const ctx = createExecutionContext();
    const withTurnstile = { ...voiceEnv, TURNSTILE_SECRET: "s", TURNSTILE_SITE_KEY: "site" };
    const res = await worker.fetch(new Request("https://brain.test/api/v1/guest-meetings/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: code(m), name: "Pat", password: "open-sesame" }) }), withTurnstile as typeof env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(403);
    const ctx2 = createExecutionContext();
    const info = await worker.fetch(new Request(`https://brain.test/api/v1/guest-meetings/info?code=${code(m)}`), withTurnstile as typeof env, ctx2);
    await waitOnExecutionContext(ctx2);
    expect(((await info.json()) as GuestMeetingInfo).turnstileSiteKey).toBe("site");
  });
});
