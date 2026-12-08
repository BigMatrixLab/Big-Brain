import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { VoiceChatMessage, VoiceJoinResult, VoiceRoomEvent } from "@big-brain/types";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { VOICE_CHAT_KEEP, VOICE_CHAT_MIN_GAP_MS, addChat, canChat, emptyRoom, join, markConnected, markDisconnected } from "../src/durable/voice-room-state";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { seed as voiceSeed } from "../src/modules/voice/seed";
import { seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * The chat inside a voice channel: only people in the call read and post, and it is deleted when the call ends.
 * lng_monsoon is Monsoon Sensors' voice channel; usr_ayesha and usr_nadia are members.
 */

const voiceEnv = { ...env, VOICE_ENABLED: "true", REALTIME_APP_ID: "app-1", REALTIME_APP_TOKEN: "app-token", TURN_KEY_ID: "turn-1", TURN_KEY_API_TOKEN: "turn-token" };
const ROOM = "lng_monsoon";

function stubRealtime(): void {
  let n = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/sessions/new")) return Response.json({ sessionId: `rt-chat-${++n}` });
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

let n = 0;
async function joinRoom(as: string): Promise<VoiceJoinResult> {
  const res = await v("POST", `/api/v1/voice/rooms/${ROOM}/join`, as, { deviceId: `chat-dev-${String(++n).padStart(4, "0")}`, kind: "laptop" });
  expect(res.status).toBe(200);
  return (await res.json()) as VoiceJoinResult;
}

/** Opens the room socket and collects every event it gets. */
async function socket(as: string, joined: VoiceJoinResult) {
  const res = await v("GET", `/ws/voice/rooms/${ROOM}?device=${joined.deviceId}&token=${encodeURIComponent(joined.socketToken)}`, as, undefined, { upgrade: "websocket" });
  expect(res.status).toBe(101);
  const ws = res.webSocket as WebSocket;
  const events: VoiceRoomEvent[] = [];
  const waiters: (() => void)[] = [];
  ws.accept();
  ws.addEventListener("message", (e) => {
    events.push(JSON.parse(String(e.data)) as VoiceRoomEvent);
    for (const w of waiters.splice(0)) w();
  });
  const until = async (test: (events: VoiceRoomEvent[]) => boolean) => {
    for (let i = 0; i < 40 && !test(events); i++) await new Promise<void>((r) => (waiters.push(r), setTimeout(r, 50)));
    return events;
  };
  return { ws, events, until };
}

const chats = (events: VoiceRoomEvent[]) => events.flatMap((e) => (e.type === "chat" ? [e.message] : []));
const history = (events: VoiceRoomEvent[]) => events.find((e): e is Extract<VoiceRoomEvent, { type: "chat_history" }> => e.type === "chat_history")?.messages;

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
  await seedModule(voiceSeed);
});

afterEach(() => vi.unstubAllGlobals());

describe("voice chat rules (no sockets)", () => {
  it("lets only a connected device in the room post, not too often", () => {
    const room = emptyRoom();
    join(room, { person: { id: "usr_nadia", name: "Nadia" }, deviceId: "d1", kind: "laptop", sessionId: "s", muted: false, status: "online" }, 0);
    markConnected(room, "d1");
    expect(canChat(room, "d1", "usr_nadia", 1000, undefined)).toBe(true);
    expect(canChat(room, "d1", "usr_ayesha", 1000, undefined)).toBe(false);
    expect(canChat(room, "d2", "usr_nadia", 1000, undefined)).toBe(false);
    expect(canChat(room, "d1", "usr_nadia", 1000, 1000 - VOICE_CHAT_MIN_GAP_MS + 1)).toBe(false);
    markDisconnected(room, "d1", 2000);
    expect(canChat(room, "d1", "usr_nadia", 5000, undefined)).toBe(false);
  });

  it("keeps the newest messages only", () => {
    let log: VoiceChatMessage[] = [];
    for (let i = 0; i < VOICE_CHAT_KEEP + 5; i++) log = addChat(log, { id: String(i), userId: "u", name: "U", text: `m${i}`, at: "" });
    expect(log).toHaveLength(VOICE_CHAT_KEEP);
    expect(log[0]?.text).toBe("m5");
  });
});

describe("voice chat over the room socket", () => {
  it("reaches everyone in the call, is sent to people who join later, and is gone when the call ends", async () => {
    stubRealtime();
    const ayeshaJoin = await joinRoom("usr_ayesha");
    const ayesha = await socket("usr_ayesha", ayeshaJoin);
    expect(history(await ayesha.until((e) => history(e) !== undefined))).toEqual([]);
    const nadiaJoin = await joinRoom("usr_nadia");
    const nadia = await socket("usr_nadia", nadiaJoin);
    await nadia.until((e) => history(e) !== undefined);

    nadia.ws.send(JSON.stringify({ type: "chat", text: "  Sharing the sensor map now  " }));
    const got = chats(await ayesha.until((e) => chats(e).length > 0));
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ userId: "usr_nadia", text: "Sharing the sensor map now" });
    expect(chats(await nadia.until((e) => chats(e).length > 0))).toHaveLength(1);

    // Empty and over-long messages are ignored, and a second message straight away is throttled.
    nadia.ws.send(JSON.stringify({ type: "chat", text: "   " }));
    nadia.ws.send(JSON.stringify({ type: "chat", text: "x".repeat(501) }));
    nadia.ws.send(JSON.stringify({ type: "chat", text: "too soon" }));
    await new Promise((r) => setTimeout(r, 200));
    expect(chats(ayesha.events).map((m) => m.text)).toEqual(["Sharing the sensor map now"]);

    // Someone joining later gets the chat so far.
    const rafiJoin = await joinRoom("usr_rafi");
    const rafi = await socket("usr_rafi", rafiJoin);
    expect(history(await rafi.until((e) => history(e) !== undefined))?.map((m) => m.text)).toEqual(["Sharing the sensor map now"]);

    // Everyone leaves: the call ends and its chat is deleted.
    for (const [as, j] of [["usr_ayesha", ayeshaJoin], ["usr_nadia", nadiaJoin], ["usr_rafi", rafiJoin]] as const) {
      expect((await v("POST", `/api/v1/voice/rooms/${ROOM}/leave`, as, { deviceId: j.deviceId })).status).toBe(200);
    }
    const again = await joinRoom("usr_ayesha");
    const fresh = await socket("usr_ayesha", again);
    expect(history(await fresh.until((e) => history(e) !== undefined))).toEqual([]);
    fresh.ws.close();
    await v("POST", `/api/v1/voice/rooms/${ROOM}/leave`, "usr_ayesha", { deviceId: again.deviceId });
  });
});
