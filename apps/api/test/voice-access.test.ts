import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { VoiceChannel, VoiceJoinResult, VoiceRoomAccess, VoiceRoomState } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { seed as voiceSeed } from "../src/modules/voice/seed";
import { db, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Meeting room access (Admins and Superadmins): the audience (everyone, Company, Lab, a project's members, or chosen
 * people only), the allow list and the block list. lng_lab and lng_solutions are open to everyone; lng_monsoon is
 * Monsoon Sensors'. usr_nadia: Lab, Monsoon member. usr_misbah: Company Member, not in Monsoon. usr_farhan, usr_rafi:
 * Admins. usr_tanvir: Superadmin.
 */

const voiceEnv = { ...env, VOICE_ENABLED: "true", REALTIME_APP_ID: "app-1", REALTIME_APP_TOKEN: "app-token", TURN_KEY_ID: "turn-1", TURN_KEY_API_TOKEN: "turn-token" };

function stubRealtime(): void {
  let n = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/sessions/new")) return Response.json({ sessionId: `rt-access-${++n}` });
    if (url.includes("/generate-ice-servers")) return Response.json({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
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

async function v(method: string, path: string, as: string, body?: unknown): Promise<Response> {
  const ctx = createExecutionContext();
  const h: Record<string, string> = { accept: "application/json", cookie: await sessionFor(as) };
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
const joinBody = () => ({ deviceId: `access-dev-${String(++deviceCount).padStart(4, "0")}`, kind: "laptop" });
const join = (roomId: string, as: string) => vj<VoiceJoinResult>("POST", `/api/v1/voice/rooms/${roomId}/join`, as, joinBody());
const sees = async (as: string, roomId: string) => (await vj<{ items: VoiceChannel[] }>("GET", "/api/v1/voice/channels", as)).items.some((i) => i.id === roomId);
const setAccess = (roomId: string, as: string, body: unknown, status = 200) => vj<VoiceRoomAccess>("PUT", `/api/v1/voice/rooms/${roomId}/access`, as, body, status);
const open = { audience: "everyone", allowedIds: [], blockedIds: [] };

describe("Meeting room access", () => {
  it("only Admins and Superadmins read and change it", async () => {
    expect((await v("GET", "/api/v1/voice/rooms/lng_lab/access", "usr_misbah")).status).toBe(403);
    expect((await v("PUT", "/api/v1/voice/rooms/lng_lab/access", "usr_nadia", open)).status).toBe(403);
    const access = await vj<VoiceRoomAccess>("GET", "/api/v1/voice/rooms/lng_lab/access", "usr_farhan");
    expect(access).toMatchObject({ roomId: "lng_lab", audience: "everyone", allowed: [], blocked: [] });
    expect((await vj<VoiceRoomAccess>("GET", "/api/v1/voice/rooms/lng_monsoon/access", "usr_rafi")).audience).toBe("project");
  });

  it("makes a room invite only: just the chosen people, plus Admins and Superadmins, see and join it; audited", async () => {
    stubRealtime();
    const saved = await setAccess("lng_solutions", "usr_tanvir", { audience: "people", allowedIds: ["usr_nadia"], blockedIds: [] });
    expect(saved).toMatchObject({ audience: "people", blocked: [] });
    expect(saved.allowed.map((p) => p.id)).toEqual(["usr_nadia"]);
    expect(await sees("usr_misbah", "lng_solutions")).toBe(false);
    const refused = await v("POST", "/api/v1/voice/rooms/lng_solutions/join", "usr_misbah", joinBody());
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toBe("This meeting room is only for the people an Admin chose.");
    expect((await vj<{ items: VoiceChannel[] }>("GET", "/api/v1/voice/channels", "usr_nadia")).items.find((i) => i.id === "lng_solutions")).toMatchObject({ inviteOnly: true });
    await join("lng_solutions", "usr_nadia");
    await join("lng_solutions", "usr_farhan");
    const audit = (await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "voice.room_access_changed")).all()).find((a) => a.targetId === "lng_solutions");
    expect(audit).toMatchObject({ actorId: "usr_tanvir", details: "Meeting room open to chosen people only; allowed Nadia Karim" });
    await setAccess("lng_solutions", "usr_tanvir", open);
    expect(await sees("usr_misbah", "lng_solutions")).toBe(true);
  });

  it("blocks someone whatever the audience, and sends them out if they are inside", async () => {
    stubRealtime();
    await join("lng_lab", "usr_misbah");
    await join("lng_lab", "usr_nadia");
    const saved = await setAccess("lng_lab", "usr_farhan", { audience: "everyone", allowedIds: [], blockedIds: ["usr_misbah"] });
    expect(saved.blocked.map((p) => p.id)).toEqual(["usr_misbah"]);
    const room = await vj<{ room: VoiceRoomState }>("GET", "/api/v1/voice/rooms/lng_lab", "usr_nadia");
    expect(room.room.devices.map((d) => d.userId)).toEqual(["usr_nadia"]);
    expect(await sees("usr_misbah", "lng_lab")).toBe(false);
    const refused = await v("POST", "/api/v1/voice/rooms/lng_lab/join", "usr_misbah", joinBody());
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toBe("You cannot join this meeting room.");
    // Admins can be blocked too; unblocking lets them back.
    await setAccess("lng_lab", "usr_tanvir", { audience: "everyone", allowedIds: [], blockedIds: ["usr_misbah", "usr_rafi"] });
    expect(await sees("usr_rafi", "lng_lab")).toBe(false);
    await setAccess("lng_lab", "usr_tanvir", open);
    expect(await sees("usr_misbah", "lng_lab")).toBe(true);
    expect(await sees("usr_rafi", "lng_lab")).toBe(true);
  });

  it("opens a room to one project's members, or to an entity", async () => {
    await setAccess("lng_lab", "usr_tanvir", { audience: "project", projectId: "prj_monsoon", allowedIds: [], blockedIds: [] });
    expect(await sees("usr_misbah", "lng_lab")).toBe(false);
    expect(await sees("usr_nadia", "lng_lab")).toBe(true);
    const lab = await setAccess("lng_lab", "usr_tanvir", { audience: "lab", allowedIds: [], blockedIds: [] });
    expect(lab).toMatchObject({ audience: "lab", projectId: null });
    expect(await sees("usr_misbah", "lng_lab")).toBe(false);
    await setAccess("lng_lab", "usr_tanvir", open);
    expect(await sees("usr_misbah", "lng_lab")).toBe(true);
  });

  it("refuses blocking a Superadmin or yourself, the same person on both lists, and unknown people", async () => {
    expect((await v("PUT", "/api/v1/voice/rooms/lng_lab/access", "usr_farhan", { ...open, blockedIds: ["usr_tanvir"] })).status).toBe(400);
    expect((await v("PUT", "/api/v1/voice/rooms/lng_lab/access", "usr_farhan", { ...open, blockedIds: ["usr_farhan"] })).status).toBe(400);
    expect((await v("PUT", "/api/v1/voice/rooms/lng_lab/access", "usr_farhan", { audience: "people", allowedIds: ["usr_nadia"], blockedIds: ["usr_nadia"] })).status).toBe(400);
    expect((await v("PUT", "/api/v1/voice/rooms/lng_lab/access", "usr_farhan", { audience: "people", allowedIds: [], blockedIds: [] })).status).toBe(400);
    expect((await v("PUT", "/api/v1/voice/rooms/lng_lab/access", "usr_farhan", { audience: "project", allowedIds: [], blockedIds: [] })).status).toBe(400);
    expect((await v("PUT", "/api/v1/voice/rooms/lng_lab/access", "usr_farhan", { ...open, blockedIds: ["usr_nobody"] })).status).toBe(404);
  });
});
