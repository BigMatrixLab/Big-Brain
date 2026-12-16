import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import type { AuditEntry, Meeting, Page, VoiceChannel, VoiceJoinResult, VoicePresenceEvent, VoiceRoomEvent, VoiceRoomState } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { canTalk, emptyRoom, join, leave, patchDevice, setHand, stageAction } from "../src/durable/voice-room-state";
import { roomIdOfLink } from "../src/modules/voice/meetings";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as meetingsSeed } from "../src/modules/meetings/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { seed as voiceSeed } from "../src/modules/voice/seed";
import { db, json, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Voice phase 3: presence pushed over a socket, meetings held in voice channels (the badge and the start-time
 * notice), and the stage with raised hands. lng_monsoon is Monsoon Sensors' voice channel: usr_ayesha is a Member
 * and the project's lead (she moderates), usr_nadia a Member, usr_misbah is outside the project.
 */

const voiceEnv = { ...env, VOICE_ENABLED: "true", REALTIME_APP_ID: "app-1", REALTIME_APP_TOKEN: "app-token", TURN_KEY_ID: "turn-1", TURN_KEY_API_TOKEN: "turn-token", CRON_SECRET: "test-cron-secret" };
const ROOM = "lng_monsoon";
const LEAD = "usr_ayesha";
/** Only Admins and Superadmins call meetings; the project lead is invited. */
const ADMIN = "usr_tanvir";
const MEMBER = "usr_nadia";
const OUTSIDER = "usr_misbah";

function stubRealtime(): void {
  let n = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/sessions/new")) return Response.json({ sessionId: `rt-p3-${++n}` });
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

let n = 0;
const joinRoom = (as: string) => vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${ROOM}/join`, as, { deviceId: `p3-dev-${String(++n).padStart(4, "0")}`, kind: "laptop" });
const leaveRoom = (as: string, j: VoiceJoinResult) => v("POST", `/api/v1/voice/rooms/${ROOM}/leave`, as, { deviceId: j.deviceId });

/** A socket that keeps every JSON event, with a wait for one that matches. */
async function open<T>(path: string, as: string) {
  const res = await v("GET", path, as, undefined, { upgrade: "websocket" });
  expect(res.status).toBe(101);
  const ws = res.webSocket as WebSocket;
  const events: T[] = [];
  ws.accept();
  ws.addEventListener("message", (e) => {
    events.push(JSON.parse(String(e.data)) as T);
  });
  const until = async (test: (e: T[]) => boolean) => {
    for (let i = 0; i < 60 && !test(events); i++) await new Promise((r) => setTimeout(r, 25));
    return events;
  };
  return { ws, events, until };
}
const roomSocket = (as: string, j: VoiceJoinResult) => open<VoiceRoomEvent>(`/ws/voice/rooms/${ROOM}?device=${j.deviceId}&token=${encodeURIComponent(j.socketToken)}`, as);
const roomNow = async (as: string) => (await vj<{ room: VoiceRoomState }>("GET", `/api/v1/voice/rooms/${ROOM}`, as)).room;

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
  await seedModule(voiceSeed);
  await seedModule(meetingsSeed);
});

afterEach(() => vi.unstubAllGlobals());

describe("stage rules (no sockets)", () => {
  it("lets only speakers unmute while a stage is on, and clears hands of people who leave", () => {
    const room = emptyRoom();
    const p = (id: string) => ({ person: { id, name: id }, deviceId: `d-${id}`, kind: "laptop" as const, sessionId: "s", muted: false, status: "online" as const });
    join(room, p("lead"), 0);
    join(room, p("guest"), 0);
    expect(stageAction(room, "start", "lead")).toBe(true);
    expect(room.devices.find((d) => d.userId === "guest")?.muted).toBe(true);
    expect(canTalk(room, "guest")).toBe(false);
    patchDevice(room, "d-guest", { muted: false });
    expect(room.devices.find((d) => d.userId === "guest")?.muted).toBe(true);
    // Someone joining later is muted too.
    join(room, p("late"), 0);
    expect(room.devices.find((d) => d.userId === "late")?.muted).toBe(true);
    expect(setHand(room, "guest", true, 10)).toBe(true);
    expect(stageAction(room, "invite", "lead", "guest")).toBe(true);
    expect(room.hands).toEqual([]);
    patchDevice(room, "d-guest", { muted: false });
    expect(room.devices.find((d) => d.userId === "guest")?.muted).toBe(false);
    expect(stageAction(room, "audience", "lead", "guest")).toBe(true);
    expect(room.devices.find((d) => d.userId === "guest")?.muted).toBe(true);
    setHand(room, "late", true, 20);
    leave(room, "d-late");
    expect(room.hands).toEqual([]);
    expect(stageAction(room, "end", "lead")).toBe(true);
    patchDevice(room, "d-guest", { muted: false });
    expect(room.devices.find((d) => d.userId === "guest")?.muted).toBe(false);
  });

  it("reads the room from a Big Brain room link only", () => {
    expect(roomIdOfLink("https://app.example/voice/?room=lng_monsoon")).toBe("lng_monsoon");
    expect(roomIdOfLink("https://meet.google.com/abc-defg-hij")).toBeNull();
    expect(roomIdOfLink("not a link")).toBeNull();
  });
});

describe("presence over a socket", () => {
  it("sends the watched rooms at once, then every change, and nothing about rooms the person cannot see", async () => {
    stubRealtime();
    const member = await open<VoicePresenceEvent>("/ws/voice/presence", MEMBER);
    const outsider = await open<VoicePresenceEvent>("/ws/voice/presence", OUTSIDER);
    const first = (await member.until((e) => e.length > 0))[0];
    expect(first?.full).toBe(true);
    expect(first?.rooms[ROOM]).toEqual([]);
    expect(((await outsider.until((e) => e.length > 0))[0]?.rooms ?? {})[ROOM]).toBeUndefined();

    const j = await joinRoom(LEAD);
    const sock = await roomSocket(LEAD, j);
    const seen = await member.until((e) => e.some((x) => (x.rooms[ROOM] ?? []).some((p) => p.id === LEAD)));
    expect(seen.some((x) => !x.full && (x.rooms[ROOM] ?? []).some((p) => p.id === LEAD))).toBe(true);
    expect(outsider.events.some((x) => ROOM in x.rooms && !x.full)).toBe(false);

    sock.ws.close();
    await leaveRoom(LEAD, j);
    await member.until((e) => e.at(-1)?.rooms[ROOM]?.length === 0);
    expect(member.events.at(-1)?.rooms[ROOM]).toEqual([]);
    member.ws.close();
    outsider.ws.close();
  });

  it("needs a session and an upgrade", async () => {
    expect((await v("GET", "/ws/voice/presence", null, undefined, { upgrade: "websocket" })).status).toBe(401);
    expect((await v("GET", "/ws/voice/presence", MEMBER)).status).toBe(426);
  });
});

describe("the stage", () => {
  it("is run by the project's lead: the audience stays muted, raises hands and is invited to speak; audited", async () => {
    stubRealtime();
    const lead = await joinRoom(LEAD);
    const member = await joinRoom(MEMBER);
    const memberSock = await roomSocket(MEMBER, member);
    await memberSock.until((e) => e.length > 0);
    expect((await v("POST", `/api/v1/voice/rooms/${ROOM}/stage`, MEMBER, { action: "start" })).status).toBe(403);
    expect((await v("POST", `/api/v1/voice/rooms/${ROOM}/stage`, LEAD, { action: "invite" })).status).toBe(400);

    const started = (await vj<{ room: VoiceRoomState }>("POST", `/api/v1/voice/rooms/${ROOM}/stage`, LEAD, { action: "start" })).room;
    expect(started).toMatchObject({ stage: true, speakerIds: [LEAD] });
    expect(started.devices.find((d) => d.userId === MEMBER)?.muted).toBe(true);

    // The audience cannot unmute; the room tells the device it is still muted.
    const before = memberSock.events.length;
    memberSock.ws.send(JSON.stringify({ type: "state", muted: false }));
    await memberSock.until((e) => e.length > before);
    expect((await roomNow(MEMBER)).devices.find((d) => d.userId === MEMBER)?.muted).toBe(true);

    memberSock.ws.send(JSON.stringify({ type: "hand", raised: true }));
    await memberSock.until((e) => e.some((x) => x.type === "room" && x.room.hands.some((h) => h.userId === MEMBER)));
    expect((await roomNow(LEAD)).hands.map((h) => h.userId)).toEqual([MEMBER]);

    const invited = (await vj<{ room: VoiceRoomState }>("POST", `/api/v1/voice/rooms/${ROOM}/stage`, LEAD, { action: "invite", userId: MEMBER })).room;
    expect(invited).toMatchObject({ speakerIds: [LEAD, MEMBER], hands: [] });
    memberSock.ws.send(JSON.stringify({ type: "state", muted: false }));
    await memberSock.until((e) => e.some((x) => x.type === "room" && x.room.devices.some((d) => d.userId === MEMBER && !d.muted)));
    expect((await roomNow(MEMBER)).devices.find((d) => d.userId === MEMBER)?.muted).toBe(false);

    const back = (await vj<{ room: VoiceRoomState }>("POST", `/api/v1/voice/rooms/${ROOM}/stage`, LEAD, { action: "audience", userId: MEMBER })).room;
    expect(back.devices.find((d) => d.userId === MEMBER)?.muted).toBe(true);
    expect((await vj<{ room: VoiceRoomState }>("POST", `/api/v1/voice/rooms/${ROOM}/stage`, LEAD, { action: "end" })).room.stage).toBe(false);

    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=100", { as: "usr_tanvir" });
    expect(log.items.filter((e) => e.action === "voice.stage_changed").length).toBeGreaterThanOrEqual(4);

    memberSock.ws.close();
    await leaveRoom(MEMBER, member);
    await leaveRoom(LEAD, lead);
    // The stage ended with the call.
    expect((await roomNow(LEAD)).stage).toBe(false);
  });

  it("is only in voice channels", async () => {
    expect((await v("POST", "/api/v1/voice/rooms/dm_misbah_nadia/stage", MEMBER, { action: "start" })).status).toBe(400);
  });
});

describe("meetings in voice channels", () => {
  const DAY = 86_400_000;
  let meetingId = "";

  it("shows the meeting on the channel's row for people who can see it", async () => {
    const day = dhakaDayKey(Date.now() + 2 * DAY);
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    const start = dhakaToUtc(y, m, d, 10);
    const meeting = await json<Meeting>("POST", "/api/v1/projects/prj_monsoon/meetings", {
      as: ADMIN,
      body: { title: "Sensor standup", start: start.toISOString(), end: new Date(start.getTime() + 30 * 60_000).toISOString(), kind: "online", link: `https://brain.test/voice/?room=${ROOM}`, inviteeIds: [MEMBER] },
    });
    meetingId = meeting.id;
    // Two days away: too far for the row. Bring it to an hour from now.
    const soon = Date.now() + 60 * 60_000;
    await db().update(schema.meetings).set({ startsAt: soon, endsAt: soon + 30 * 60_000 }).where(eq(schema.meetings.id, meetingId));
    const channels = await vj<{ items: VoiceChannel[] }>("GET", "/api/v1/voice/channels", MEMBER);
    expect(channels.items.find((c) => c.id === ROOM)?.meeting).toMatchObject({ id: meetingId, title: "Sensor standup" });
    // A member of the project who is not invited does not see it on the row.
    const tahmina = await vj<{ items: VoiceChannel[] }>("GET", "/api/v1/voice/channels", "usr_tahmina");
    expect(tahmina.items.find((c) => c.id === ROOM)?.meeting ?? null).toBeNull();
  });

  it("tells everyone invited when it starts, once, with the voice channel as the link", async () => {
    const started = Date.now() - 60_000;
    await db().update(schema.meetings).set({ startsAt: started, endsAt: started + 30 * 60_000 }).where(eq(schema.meetings.id, meetingId));
    const run = async () => {
      const res = await v("POST", "/api/internal/jobs/meeting-reminders", null, undefined, { "x-cron-secret": "test-cron-secret" });
      expect(res.status).toBe(200);
      return (await res.json()) as { started: number };
    };
    expect((await run()).started).toBe(1);
    expect((await run()).started).toBe(0);
    const pushes = await db()
      .select()
      .from(schema.outbox)
      .where(and(eq(schema.outbox.channel, "push"), eq(schema.outbox.recipient, MEMBER)))
      .all();
    const notice = pushes.map((p) => p.payload as { title?: string; body?: string; url?: string }).find((p) => p.title === "Sensor standup is starting now");
    expect(notice).toMatchObject({ url: `/chat/?v=${ROOM}&join=1`, body: "Join Monsoon Sensors" });
  });
});

describe("meeting join alerts", () => {
  it("sends the 10 and 5 minute alerts once each, with a link that joins the room", async () => {
    const day = dhakaDayKey(Date.now() + 3 * 86_400_000);
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    const start = dhakaToUtc(y, m, d, 20);
    const meeting = await json<Meeting>("POST", "/api/v1/projects/prj_monsoon/meetings", {
      as: ADMIN,
      body: { title: "Full team night", start: start.toISOString(), end: new Date(start.getTime() + 90 * 60_000).toISOString(), kind: "online", link: `https://brain.test/voice/?room=${ROOM}`, inviteeIds: [MEMBER] },
    });
    const run = async () => {
      const res = await v("POST", "/api/internal/jobs/meeting-alerts", null, undefined, { "x-cron-secret": "test-cron-secret" });
      expect(res.status).toBe(200);
      return ((await res.json()) as { alerts: number }).alerts;
    };
    const moveTo = (minutes: number) => {
      const at = Date.now() + minutes * 60_000;
      return db().update(schema.meetings).set({ startsAt: at, endsAt: at + 90 * 60_000 }).where(eq(schema.meetings.id, meeting.id));
    };
    await moveTo(11);
    expect(await run()).toBe(0);
    await moveTo(9);
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    await moveTo(4);
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    const pushes = await db().select().from(schema.outbox).where(and(eq(schema.outbox.channel, "push"), eq(schema.outbox.recipient, MEMBER))).all();
    const notices = pushes.map((p) => p.payload as { title?: string; url?: string }).filter((p) => p.title?.startsWith("Full team night starts in"));
    expect(notices.map((n) => n.title).sort()).toEqual(["Full team night starts in 10 minutes", "Full team night starts in 5 minutes"]);
    expect(notices.every((n) => n.url === `/chat/?v=${ROOM}&join=1`)).toBe(true);
    // The bell shows them too, so people who never turned push on are not left out.
    const bell = (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, MEMBER)).all()).filter((n) => n.payload.title.startsWith("Full team night starts in"));
    expect(bell.map((n) => n.payload.title).sort()).toEqual(["Full team night starts in 10 minutes", "Full team night starts in 5 minutes"]);
    expect(bell.every((n) => n.payload.link === `/chat/?v=${ROOM}&join=1`)).toBe(true);
  });
});
