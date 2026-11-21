import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import type { CalendarSettings, Meeting } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { encryptString } from "../src/lib/crypto";
import { runCalendarJob, type OutboxRow } from "../src/modules/calendar/google/sync";
import { seed as meetingsSeed } from "../src/modules/meetings/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Direct Google Calendar sync with Google mocked: a fetch stub stands in for
 * oauth2.googleapis.com and the Calendar API. Nothing here reaches the network.
 */

const DAY = 86_400_000;
const googleEnv = { ...env, GOOGLE_CALENDAR_ENABLED: "true", GOOGLE_OAUTH_CLIENT_ID: "client-id", GOOGLE_OAUTH_CLIENT_SECRET: "client-secret", CALENDAR_TOKEN_KEY: "test-calendar-key" };

interface Seen {
  method: string;
  url: string;
  body: string;
}

/** Stubs fetch; `answer` decides each Google response. Returns every call made. */
function stubGoogle(answer: (req: Seen) => Response | undefined = () => undefined): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = { method: init?.method ?? "GET", url: String(input instanceof Request ? input.url : input), body: typeof init?.body === "string" ? init.body : "" };
    seen.push(req);
    const custom = answer(req);
    if (custom) return custom;
    if (req.url.startsWith("https://oauth2.googleapis.com/token")) return Response.json({ access_token: "access-1", refresh_token: "refresh-1", expires_in: 3600 });
    if (req.url.startsWith("https://oauth2.googleapis.com/revoke")) return new Response(null, { status: 200 });
    if (req.method === "GET" && req.url.includes("maxResults=1")) return Response.json({ summary: "person@gmail.com", items: [] });
    if (req.method === "GET") return Response.json({ items: [] });
    if (req.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({ id: "x" });
  });
  return seen;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(meetingsSeed);
});

async function connect(userId: string): Promise<void> {
  const now = Date.now();
  const values = { status: "connected" as const, refreshTokenEnc: await encryptString(googleEnv.CALENDAR_TOKEN_KEY, "refresh-1"), connectedAt: now, updatedAt: now, googleEmail: null, lastError: null };
  await db().insert(schema.calendarConnections).values({ userId, provider: "google", ...values }).onConflictDoUpdate({ target: schema.calendarConnections.userId, set: values });
  // Only meetings, so the expectations do not depend on the seeded cards.
  await db()
    .insert(schema.calendarSettings)
    .values({ userId, meetings: true, cardDeadlines: false, logbook: false, ledProjects: false, updatedAt: now })
    .onConflictDoUpdate({ target: schema.calendarSettings.userId, set: { meetings: true, cardDeadlines: false, logbook: false, ledProjects: false } });
}

function job(userId: string, op: "sync" | "full" | "disconnect" = "sync"): OutboxRow {
  const now = Date.now();
  return { id: `out_${op}_${now}`, channel: "calendar", recipient: userId, payload: { op }, status: "pending", attempts: 0, nextAttemptAt: now, lastError: null, createdAt: now, sentAt: null };
}

function inDays(days: number): { start: string; end: string } {
  const [y, m, d] = dhakaDayKey(Date.now() + days * DAY).split("-").map(Number) as [number, number, number];
  return { start: dhakaToUtc(y, m, d, 11).toISOString(), end: dhakaToUtc(y, m, d, 12).toISOString() };
}

/** Runs a job again and again, as the Dispatcher would, until it is done. */
async function drain(userId: string, op: "sync" | "full" | "disconnect" = "sync"): Promise<number> {
  for (let runs = 1; runs <= 40; runs++) if ((await runCalendarJob(googleEnv, db(), job(userId, op), 20)).done) return runs;
  throw new Error("The job never finished");
}

const eventCalls = (seen: Seen[], method: string) => seen.filter((s) => s.method === method && s.url.startsWith("https://www.googleapis.com/calendar/v3/calendars/primary/events"));

async function viaWorker(path: string, init: RequestInit & { cookie: string }): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`https://brain.test${path}`, { ...init, headers: { cookie: init.cookie, accept: "application/json" } }), googleEnv, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

describe("Google Calendar: connecting", () => {
  it("shows Connect as unavailable while it is not set up", async () => {
    const s = await json<CalendarSettings>("GET", "/api/v1/me/calendar", { as: "usr_rafi" });
    expect(s.google.available).toBe(false);
  });

  it("runs the PKCE flow, stores the refresh token encrypted and audits the connection", async () => {
    const seen = stubGoogle();
    const session = await sessionFor("usr_nadia");
    const start = await viaWorker("/api/v1/me/calendar/google/connect", { method: "POST", cookie: session });
    expect(start.status).toBe(200);
    const url = new URL(((await start.json()) as { url: string }).url);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/calendar.events");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/v1\/calendar\/google\/callback$/);
    const pending = /bb_gcal=([^;]+)/.exec(start.headers.get("set-cookie") ?? "")?.[1];
    expect(pending).toBeTruthy();

    const wrongState = await viaWorker(`/api/v1/calendar/google/callback?code=abc&state=wrong`, { method: "GET", cookie: `${session}; bb_gcal=${pending}` });
    expect(wrongState.headers.get("location")).toMatch(/google=error$/);

    const done = await viaWorker(`/api/v1/calendar/google/callback?code=abc&state=${url.searchParams.get("state")}`, { method: "GET", cookie: `${session}; bb_gcal=${pending}` });
    expect(done.status).toBe(302);
    expect(done.headers.get("location")).toMatch(/\/settings\/\?tab=calendar&google=connected$/);
    const exchange = seen.find((s) => s.url.startsWith("https://oauth2.googleapis.com/token") && s.body.includes("grant_type=authorization_code"));
    expect(exchange?.body).toContain("code_verifier=");

    const row = await db().select().from(schema.calendarConnections).where(eq(schema.calendarConnections.userId, "usr_nadia")).get();
    expect(row?.status).toBe("connected");
    expect(row?.refreshTokenEnc).toBeTruthy();
    expect(row?.refreshTokenEnc).not.toContain("refresh-1");
    const audit = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "account.google_calendar_connected"), eq(schema.auditLog.actorId, "usr_nadia"))).all();
    expect(audit).toHaveLength(1);
    const queued = await db().select().from(schema.outbox).where(and(eq(schema.outbox.channel, "calendar"), eq(schema.outbox.recipient, "usr_nadia"))).all();
    expect(queued.length).toBeGreaterThan(0);
  });
});

describe("Google Calendar: syncing", () => {
  it("creates, updates and removes a cancelled meeting, only ever touching tagged events", async () => {
    await connect("usr_rafi");
    const t = inDays(3);
    const meeting = await json<Meeting>("POST", "/api/v1/meetings", {
      as: "usr_farhan",
      body: { title: "Google sync check", ...t, kind: "in-person", place: "Room 3", entityId: null, inviteeIds: ["usr_rafi"] },
    });

    // A tiny budget stops part way; the next run carries on from the saved progress.
    let seen = stubGoogle();
    const partial = await runCalendarJob(googleEnv, db(), job("usr_rafi"), 3);
    expect(partial.done).toBe(false);
    await drain("usr_rafi");
    const inserts = eventCalls(seen, "POST").map((s) => JSON.parse(s.body) as { id: string; summary: string; extendedProperties: { private: Record<string, string> } });
    const ours = inserts.find((b) => b.summary === "Google sync check");
    expect(ours?.extendedProperties.private).toEqual({ bigBrain: "1", bigBrainId: `meeting:${meeting.id}` });
    for (const body of inserts) expect(body.extendedProperties.private.bigBrain).toBe("1");
    const mapped = await db().select().from(schema.calendarGoogleEvents).where(and(eq(schema.calendarGoogleEvents.userId, "usr_rafi"), eq(schema.calendarGoogleEvents.itemId, `meeting:${meeting.id}`))).get();
    expect(mapped?.googleEventId).toBe(ours?.id);
    const conn = await db().select().from(schema.calendarConnections).where(eq(schema.calendarConnections.userId, "usr_rafi")).get();
    expect(conn?.lastSyncedAt).toBeTruthy();
    expect(conn?.googleEmail).toBe("person@gmail.com");

    // Nothing changed: no calls beyond the token refresh.
    seen = stubGoogle();
    expect(await drain("usr_rafi")).toBe(1);
    expect(eventCalls(seen, "POST").length + eventCalls(seen, "PATCH").length + eventCalls(seen, "DELETE").length).toBe(0);

    await json("PATCH", `/api/v1/meetings/${meeting.id}`, { as: "usr_farhan", body: { title: "Google sync check, moved" } });
    seen = stubGoogle();
    await drain("usr_rafi");
    const patches = eventCalls(seen, "PATCH");
    expect(patches).toHaveLength(1);
    expect(patches[0]!.url).toContain(encodeURIComponent(mapped!.googleEventId));
    expect(JSON.parse(patches[0]!.body).summary).toBe("Google sync check, moved");

    await json("POST", `/api/v1/meetings/${meeting.id}/cancel`, { as: "usr_farhan", body: { reason: "Not needed" } });
    seen = stubGoogle();
    await drain("usr_rafi");
    const deletes = eventCalls(seen, "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]!.url).toContain(encodeURIComponent(mapped!.googleEventId));
    const gone = await db().select().from(schema.calendarGoogleEvents).where(and(eq(schema.calendarGoogleEvents.userId, "usr_rafi"), eq(schema.calendarGoogleEvents.itemId, `meeting:${meeting.id}`))).get();
    expect(gone).toBeUndefined();
  });

  it("marks the connection as needing reconnect when Google refuses the refresh token", async () => {
    await connect("usr_misbah");
    stubGoogle((req) => (req.url.startsWith("https://oauth2.googleapis.com/token") ? Response.json({ error: "invalid_grant" }, { status: 400 }) : undefined));
    const result = await runCalendarJob(googleEnv, db(), job("usr_misbah"), 40);
    expect(result.done).toBe(true);
    const row = await db().select().from(schema.calendarConnections).where(eq(schema.calendarConnections.userId, "usr_misbah")).get();
    expect(row?.status).toBe("needs_reconnect");
    expect(row?.lastError).toMatch(/Connect again/);
    const s = await json<CalendarSettings>("GET", "/api/v1/me/calendar", { as: "usr_misbah" });
    expect(s.google.status).toBe("needs_reconnect");
    expect(s.google.problem).toMatch(/Connect again/);
  });
});

describe("Google Calendar: disconnecting", () => {
  it("deletes only events with the Big Brain tag, revokes the token and audits", async () => {
    await connect("usr_ayesha");
    const res = await call("POST", "/api/v1/me/calendar/google/disconnect", { as: "usr_ayesha" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as CalendarSettings).google.status).toBe("disconnecting");
    const audit = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "account.google_calendar_disconnected"), eq(schema.auditLog.actorId, "usr_ayesha"))).all();
    expect(audit).toHaveLength(1);
    // The request above already woke the real Dispatcher (sync is off there); put the row back.
    await db().update(schema.calendarConnections).set({ status: "disconnecting" }).where(eq(schema.calendarConnections.userId, "usr_ayesha"));
    const encrypted = await encryptString(googleEnv.CALENDAR_TOKEN_KEY, "refresh-1");
    await db().update(schema.calendarConnections).set({ refreshTokenEnc: encrypted }).where(eq(schema.calendarConnections.userId, "usr_ayesha"));

    const seen = stubGoogle((req) =>
      req.method === "GET" && req.url.includes("privateExtendedProperty")
        ? Response.json({
            items: [
              { id: "bbtagged1", extendedProperties: { private: { bigBrain: "1", bigBrainId: "meeting:x" } } },
              { id: "theirs", extendedProperties: { private: { other: "1" } } },
              { id: "plain" },
            ],
          })
        : undefined,
    );
    const result = await runCalendarJob(googleEnv, db(), job("usr_ayesha", "disconnect"), 40);
    expect(result.done).toBe(true);
    const list = seen.find((s) => s.method === "GET" && s.url.includes("privateExtendedProperty"));
    expect(decodeURIComponent(list!.url)).toContain("privateExtendedProperty=bigBrain=1");
    const deletes = eventCalls(seen, "DELETE");
    expect(deletes.map((d) => d.url.split("/").pop())).toEqual(["bbtagged1"]);
    expect(seen.some((s) => s.url.startsWith("https://oauth2.googleapis.com/revoke"))).toBe(true);
    const row = await db().select().from(schema.calendarConnections).where(eq(schema.calendarConnections.userId, "usr_ayesha")).get();
    expect(row?.status).toBe("disconnected");
    expect(row?.refreshTokenEnc).toBeNull();
  });
});
