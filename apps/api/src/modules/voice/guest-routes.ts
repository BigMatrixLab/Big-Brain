import { schema, type Db } from "@big-brain/db";
import { formatDateTime } from "@big-brain/shared";
import type { GuestJoinResult, GuestMeeting, GuestUsage, GuestMeetingInfo, GuestWaiting } from "@big-brain/types";
import { guestControlInput, guestInviteInput, guestMeetingPatch, guestDecisionInput, guestInfoQuery, guestJoinInput, guestMeetingCreate } from "@big-brain/validation";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid, notFound, rateLimited } from "../../common/errors";
import { assertLevel, isSuperadmin } from "../../common/permissions";
import { clientIp } from "../../common/proxy";
import { kickDispatcher } from "../../common/notify";
import { newId } from "../../lib/ids";
import { requireViewer, type Viewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import { decryptString, encryptString, safeEqual } from "../../lib/crypto";
import { guestTokenOf } from "./actor";
import { meetingByCode, meetingById, meetingState, newGuestId, newMeetingCode, newMeetingId, openForOthers, signGuestToken, verifyGuestToken, type MeetingRow } from "./guest";
import { describeGuestRoom } from "./guest";
import { roomStub } from "./access";
import { unwrap } from "./service";

/*
 * Guest meetings (decision 0021, docs/07-api "Guest meetings").
 *  - Public, no sign-in: GET /v1/guest-meetings/info?code=, POST /v1/guest-meetings/join. Rate limited per IP and
 *    per meeting; the password is checked here and never stored in the clear.
 *  - Staff: create, list, read, end, and the waiting room. Everyone with an active account may host; the host and
 *    Superadmins manage a meeting.
 * Joining the room itself goes through the usual /v1/voice/rooms/:id routes, with the guest token.
 */
export const guestRoutes = new Hono<AppEnv>();

const WINDOW_MS = 10 * 60 * 1000;
const LOCK_MS = 10 * 60 * 1000;
const INFO_LIMIT = 90;
/** Wrong passwords: per IP and meeting, and per meeting from all places together. */
const PASSWORD_LIMIT = 8;
const MEETING_PASSWORD_LIMIT = 40;

async function lockedUntil(db: Db, key: string, now: number): Promise<number | null> {
  const row = await db.select().from(schema.loginThrottle).where(eq(schema.loginThrottle.key, key)).get();
  return row?.lockedUntil && row.lockedUntil > now ? row.lockedUntil : null;
}

/** Adds one to a counter in login_throttle and locks it past the limit within the window. Returns the lock end, if locked. */
async function count(db: Db, key: string, limit: number, now: number): Promise<number | null> {
  const row = await db.select().from(schema.loginThrottle).where(eq(schema.loginThrottle.key, key)).get();
  const fresh = !row || now - row.windowStartedAt > WINDOW_MS;
  const failed = fresh ? 1 : row.failedCount + 1;
  const lock = failed > limit ? now + LOCK_MS : null;
  const started = fresh ? now : row.windowStartedAt;
  await db
    .insert(schema.loginThrottle)
    .values({ key, failedCount: failed, windowStartedAt: started, lockedUntil: lock })
    .onConflictDoUpdate({ target: schema.loginThrottle.key, set: { failedCount: failed, windowStartedAt: started, lockedUntil: lock } });
  return lock;
}

function tooMany(until: number, now = Date.now()): never {
  return rateLimited("Too many tries. Wait a few minutes and try again.", { retryAfterSeconds: Math.ceil((until - now) / 1000) });
}

function joinUrl(c: Context<AppEnv>, code: string): string {
  return `${c.env.APP_URL.replace(/\/+$/, "")}/join/?c=${code}`;
}

async function passwordOf(c: Context<AppEnv>, row: MeetingRow): Promise<string | null> {
  return row.passwordEnc ? decryptString(c.env.AUTH_SECRET, row.passwordEnc) : null;
}

async function toMeeting(c: Context<AppEnv>, row: MeetingRow, hostName: string): Promise<GuestMeeting> {
  return {
    id: row.id,
    title: row.title,
    hostId: row.hostId,
    hostName,
    startsAt: row.startsAt === null ? null : new Date(row.startsAt).toISOString(),
    endsAt: row.endsAt === null ? null : new Date(row.endsAt).toISOString(),
    accessMode: row.accessMode,
    maxPeople: row.maxPeople,
    guestChat: row.guestChat,
    joinMuted: row.joinMuted,
    password: await passwordOf(c, row),
    joinUrl: joinUrl(c, row.code),
    state: meetingState(row),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

async function hostNames(db: Db, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ids)).all();
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** The meeting when the viewer hosts it or is a Superadmin; not_found for others so ids reveal nothing. */
async function managedMeeting(c: Context<AppEnv>, viewer: Viewer): Promise<MeetingRow> {
  const row = await meetingById(c.var.db, c.req.param("id") ?? "");
  if (!row || (row.hostId !== viewer.id && !isSuperadmin(viewer))) notFound("That meeting");
  return row;
}

/**
 * Who may run a meeting: its host, a Superadmin, or a co-host (a guest the host promoted, by token). Staff answer with
 * their session, guests with their token. `viewer` is null for a guest, who leaves no audit line of their own.
 */
async function controller(c: Context<AppEnv>): Promise<{ row: MeetingRow; viewer: Viewer | null; userId: string; name: string }> {
  const id = c.req.param("id") ?? "";
  const token = guestTokenOf(c);
  if (token) {
    const claims = await verifyGuestToken(c.env.AUTH_SECRET, token);
    if (!claims || claims.m !== id || claims.a !== 1) forbidden("This meeting link expired. Open the link again.");
    const row = await meetingById(c.var.db, id);
    if (!row) notFound("That meeting");
    if (!(await roomStub(c.env, id).isCoHost(claims.g))) forbidden("Only the host and co-hosts can do that.");
    return { row, viewer: null, userId: claims.g, name: claims.n };
  }
  const viewer = requireViewer(c);
  const row = await managedMeeting(c, viewer);
  return { row, viewer, userId: viewer.id, name: viewer.name };
}

/** Turnstile is on when both its keys are set. */
function turnstileOn(c: Context<AppEnv>): boolean {
  return !!c.env.TURNSTILE_SECRET && !!c.env.TURNSTILE_SITE_KEY;
}

/** One subrequest to Cloudflare. A failed call counts as not passed. */
async function turnstilePassed(c: Context<AppEnv>, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret: c.env.TURNSTILE_SECRET as string, response: token });
    const ip = clientIp(c);
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}

function forbid403(message: string): never {
  return forbidden(message);
}

// ---------- Public ----------

guestRoutes.get("/v1/guest-meetings/info", async (c) => {
  const { code } = parseQuery(c, guestInfoQuery);
  const db = c.var.db;
  const now = Date.now();
  const until = await count(db, `guestinfo:${clientIp(c) ?? "unknown"}`, INFO_LIMIT, now);
  if (until) tooMany(until, now);
  const row = await meetingByCode(db, code);
  if (!row) notFound("That meeting");
  const host = (await hostNames(db, [row.hostId])).get(row.hostId) ?? "The host";
  const state = meetingState(row, now);
  c.header("cache-control", "no-store");
  return c.json<GuestMeetingInfo>({
    id: row.id,
    turnstileSiteKey: turnstileOn(c) ? (c.env.TURNSTILE_SITE_KEY as string) : null,
    title: row.title,
    hostName: host,
    needsPassword: row.passwordEnc !== null,
    accessMode: row.accessMode,
    startsAt: row.startsAt === null ? null : new Date(row.startsAt).toISOString(),
    endsAt: row.endsAt === null ? null : new Date(row.endsAt).toISOString(),
    state: state === "ended" ? "ended" : openForOthers(row, now) ? "open" : "early",
  });
});

/**
 * Asks to come in. The first call checks the password and returns a token; the guest then calls again with the
 * token (a reload, or while waiting to be admitted) and gets the host's answer.
 */
guestRoutes.post("/v1/guest-meetings/join", async (c) => {
  const input = await parseBody(c, guestJoinInput);
  const db = c.var.db;
  const now = Date.now();
  const row = await meetingByCode(db, input.code);
  if (!row) notFound("That meeting");
  if (meetingState(row, now) === "ended") conflict("This meeting has ended.");
  if (!openForOthers(row, now)) conflict("The host has not opened this meeting yet. Try again closer to the start time.");
  const meta = describeGuestRoom(row, { host: false, moderator: false }, now).meta;

  const claims = await verifyGuestToken(c.env.AUTH_SECRET, input.guestToken, now);
  const stub = roomStub(c.env, row.id);
  // A locked meeting turns away new guests; ones already holding a token for it may come back.
  if (!(claims && claims.m === row.id) && (await stub.lockedNow())) conflict("The host locked this meeting. Ask them to open it again.");
  let guest: { id: string; name: string };
  if (claims && claims.m === row.id) {
    guest = { id: claims.g, name: claims.n };
  } else {
    if (turnstileOn(c) && !(await turnstilePassed(c, input.turnstileToken))) forbid403("Confirm you are not a robot, then try again.");
    const ipKey = `guestpw:${clientIp(c) ?? "unknown"}:${row.id}`;
    const meetingKey = `guestpw:${row.id}`;
    const [ipLock, meetingLock] = await Promise.all([lockedUntil(db, ipKey, now), lockedUntil(db, meetingKey, now)]);
    if (ipLock ?? meetingLock) tooMany((ipLock ?? meetingLock) as number, now);
    const password = await passwordOf(c, row);
    if (password !== null && !safeEqual(input.password ?? "", password)) {
      const [a, b] = await Promise.all([count(db, ipKey, PASSWORD_LIMIT, now), count(db, meetingKey, MEETING_PASSWORD_LIMIT, now)]);
      if (a ?? b) tooMany((a ?? b) as number, now);
      forbidden("That password is not right. Check it with the host.");
    }
    guest = { id: newGuestId(), name: input.name };
  }

  const blocked = (await stub.blockedIds()).includes(guest.id);
  const status = blocked ? "denied" : row.accessMode === "anyone" ? "admitted" : await stub.wait(meta, guest.id, guest.name);
  const guestToken = await signGuestToken(c.env.AUTH_SECRET, { m: row.id, g: guest.id, n: guest.name, a: status === "admitted" ? 1 : 0 }, now);
  c.header("cache-control", "no-store");
  return c.json<GuestJoinResult>({ status, guestToken, guestId: guest.id, name: guest.name, roomId: row.id, title: row.title });
});

// ---------- Staff ----------

guestRoutes.post("/v1/guest-meetings", async (c) => {
  const viewer = requireViewer(c);
  assertLevel(viewer, "admin", "Only Admins and Superadmins can make a guest meeting.");
  const input = await parseBody(c, guestMeetingCreate);
  const now = Date.now();
  if (input.endsAt && input.endsAt <= now) invalid("The end time has already passed.", { endsAt: "Choose an end time in the future." });
  const row: MeetingRow = {
    id: newMeetingId(),
    code: newMeetingCode(),
    title: input.title,
    hostId: viewer.id,
    startsAt: input.startsAt ?? null,
    endsAt: input.endsAt ?? null,
    passwordEnc: input.password ? await encryptString(c.env.AUTH_SECRET, input.password) : null,
    accessMode: input.accessMode,
    maxPeople: input.maxPeople,
    guestChat: input.guestChat,
    joinMuted: input.joinMuted,
    endedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: viewer.id,
    deletedAt: null,
    deletedBy: null,
  };
  const db = c.var.db;
  await db.batch([
    db.insert(schema.guestMeetings).values(row),
    auditInsert(db, c, { actorId: viewer.id, action: "guest_meeting.created", target: { type: "guest_meeting", id: row.id, label: row.title }, details: `Created the guest meeting "${row.title}"${row.passwordEnc ? " with a password" : ""}, ${row.accessMode === "approval" ? "guests wait to be admitted" : "anyone with the link can join"}` }),
  ]);
  return c.json<GuestMeeting>(await toMeeting(c, row, viewer.name), 201);
});

/** The viewer's meetings (every meeting for a Superadmin), newest first. Ended ones stay listed for a day. */
guestRoutes.get("/v1/guest-meetings", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const rows = await db
    .select()
    .from(schema.guestMeetings)
    .where(and(isNull(schema.guestMeetings.deletedAt), isSuperadmin(viewer) ? undefined : eq(schema.guestMeetings.hostId, viewer.id)))
    .orderBy(desc(schema.guestMeetings.createdAt))
    .limit(100)
    .all();
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const visible = rows.filter((r) => meetingState(r) !== "ended" || (r.endedAt ?? r.endsAt ?? r.createdAt) > dayAgo);
  const names = await hostNames(db, [...new Set(visible.map((r) => r.hostId))]);
  return c.json<{ items: GuestMeeting[] }>({ items: await Promise.all(visible.map((r) => toMeeting(c, r, names.get(r.hostId) ?? "Someone"))) });
});

/** This month's guest meeting totals against the free Realtime allowance. Superadmins. */
guestRoutes.get("/v1/guest-meetings/usage", async (c) => {
  const viewer = requireViewer(c);
  if (!isSuperadmin(viewer)) forbidden("Only Superadmins see usage.");
  const month = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 7);
  const row = await c.var.db.select().from(schema.guestUsage).where(eq(schema.guestUsage.month, month)).get();
  const personHours = Math.round(((row?.personMinutes ?? 0) / 60) * 10) / 10;
  // About 1.3 GB per person-hour on camera (5 to 8 GB an hour for 6 people).
  return c.json<GuestUsage>({ month, meetings: row?.meetings ?? 0, hours: Math.round(((row?.minutes ?? 0) / 60) * 10) / 10, personHours, estimatedGb: Math.round(personHours * 1.3), freeGb: 1000 });
});

guestRoutes.get("/v1/guest-meetings/:id", async (c) => {
  const viewer = requireViewer(c);
  const row = await managedMeeting(c, viewer);
  const host = (await hostNames(c.var.db, [row.hostId])).get(row.hostId) ?? "Someone";
  return c.json<GuestMeeting>(await toMeeting(c, row, host));
});

guestRoutes.post("/v1/guest-meetings/:id/end", async (c) => {
  const { row, viewer } = await controller(c);
  if (meetingState(row) === "ended") conflict("This meeting has already ended.");
  const db = c.var.db;
  const now = Date.now();
  await db.batch([
    db.update(schema.guestMeetings).set({ endedAt: now, updatedAt: now }).where(eq(schema.guestMeetings.id, row.id)),
    ...(viewer ? [auditInsert(db, c, { actorId: viewer.id, action: "guest_meeting.ended", target: { type: "guest_meeting", id: row.id, label: row.title }, details: `Ended the guest meeting "${row.title}" for everyone` })] : []),
  ]);
  await roomStub(c.env, row.id).shutDown("ended");
  return c.json({ ok: true });
});

/** Remove a meeting from the list. A running one is ended for everyone first. Soft delete: the row and its usage totals stay. */
guestRoutes.delete("/v1/guest-meetings/:id", async (c) => {
  const viewer = requireViewer(c);
  const row = await managedMeeting(c, viewer);
  const db = c.var.db;
  const now = Date.now();
  const wasLive = meetingState(row) !== "ended";
  await db.batch([
    db.update(schema.guestMeetings).set({ endedAt: row.endedAt ?? now, deletedAt: now, deletedBy: viewer.id, updatedAt: now }).where(eq(schema.guestMeetings.id, row.id)),
    auditInsert(db, c, { actorId: viewer.id, action: "guest_meeting.deleted", target: { type: "guest_meeting", id: row.id, label: row.title }, details: `Deleted the guest meeting "${row.title}"` }),
  ]);
  if (wasLive) await roomStub(c.env, row.id).shutDown("ended");
  return c.json({ ok: true });
});

guestRoutes.get("/v1/guest-meetings/:id/waiting", async (c) => {
  const { row } = await controller(c);
  return c.json<{ items: GuestWaiting[] }>({ items: await roomStub(c.env, row.id).waiting() });
});

guestRoutes.post("/v1/guest-meetings/:id/waiting", async (c) => {
  const { row, viewer } = await controller(c);
  const input = await parseBody(c, guestDecisionInput);
  if (meetingState(row) === "ended") conflict("This meeting has ended.");
  const db = c.var.db;
  const stub = roomStub(c.env, row.id);
  const waiting = unwrap(await stub.decide(input.guestId, input.decision));
  if (viewer) await auditInsert(db, c, {
    actorId: viewer.id,
    action: "guest_meeting.guest_decided",
    target: { type: "guest_meeting", id: row.id, label: row.title },
    details: input.decision === "admit" ? `Let a guest into "${row.title}"` : `Turned a guest away from "${row.title}"`,
  });
  return c.json<{ items: GuestWaiting[] }>({ items: waiting });
});

/**
 * The host's controls: mute all, lock, the meeting-wide switches, spotlight, co-hosts, block, admit all. The room
 * enforces them; this checks who may change them. Staff changes are audited; a co-host guest leaves no audit line.
 */
guestRoutes.post("/v1/guest-meetings/:id/controls", async (c) => {
  const { row, viewer, userId, name } = await controller(c);
  const input = await parseBody(c, guestControlInput);
  if (meetingState(row) === "ended") conflict("This meeting has ended.");
  const stub = roomStub(c.env, row.id);
  // Only the host (or a Superadmin) picks co-hosts; a co-host cannot promote or block the host's team.
  if (input.action === "cohost" && viewer === null) forbid();
  let details: string;
  switch (input.action) {
    case "mute_all":
      details = `Muted ${await stub.muteAll(userId, name)} people in "${row.title}"`;
      break;
    case "admit_all":
      await stub.admitAll();
      details = `Let every waiting guest into "${row.title}"`;
      break;
    case "lock":
      await stub.setLocked(input.on);
      details = `${input.on ? "Locked" : "Unlocked"} "${row.title}"`;
      break;
    case "switch":
      await stub.setSwitch(input.name, input.allowed, name);
      details = `Turned ${input.name === "share" ? "screen sharing for everyone" : input.name === "chat" ? "chat" : input.name === "guestMics" ? "guest microphones" : "guest cameras"} ${input.allowed ? "on" : "off"} in "${row.title}"`;
      break;
    case "spotlight":
      unwrap(await stub.spotlight(input.userId));
      details = input.userId ? `Spotlighted someone in "${row.title}"` : `Removed the spotlight in "${row.title}"`;
      break;
    case "cohost":
      unwrap(await stub.setCoHost(input.userId, input.on));
      details = `${input.on ? "Made" : "Removed"} a co-host in "${row.title}"`;
      break;
    case "block":
      if (input.userId === userId) invalid("You cannot block yourself.");
      unwrap(await stub.block(input.userId, name));
      details = `Removed and blocked a guest from "${row.title}"`;
      break;
  }
  if (viewer) await auditInsert(c.var.db, c, { actorId: viewer.id, action: "guest_meeting.controls_changed", target: { type: "guest_meeting", id: row.id, label: row.title }, details });
  return c.json({ room: await stub.snapshot(describeGuestRoom(row, { host: true, moderator: false }).meta) });
});

function forbid(): never {
  return forbidden("Only the host can do that.");
}

/** A new password or a new link. The old link stops working at once; people already in the room stay. */
guestRoutes.patch("/v1/guest-meetings/:id", async (c) => {
  const viewer = requireViewer(c);
  const row = await managedMeeting(c, viewer);
  const input = await parseBody(c, guestMeetingPatch);
  if (meetingState(row) === "ended") conflict("This meeting has ended.");
  const db = c.var.db;
  const now = Date.now();
  const set: Partial<MeetingRow> = { updatedAt: now };
  if (input.password !== undefined) set.passwordEnc = input.password === null ? null : await encryptString(c.env.AUTH_SECRET, input.password);
  if (input.regenerateLink) set.code = newMeetingCode();
  const changes = [input.password === undefined ? null : input.password === null ? "removed the password" : "changed the password", input.regenerateLink ? "made a new link" : null].filter((x) => x !== null);
  await db.batch([
    db.update(schema.guestMeetings).set(set).where(eq(schema.guestMeetings.id, row.id)),
    auditInsert(db, c, { actorId: viewer.id, action: "guest_meeting.updated", target: { type: "guest_meeting", id: row.id, label: row.title }, details: `Guest meeting "${row.title}": ${changes.join(" and ")}` }),
  ]);
  const next = { ...row, ...set } as MeetingRow;
  const host = (await hostNames(db, [row.hostId])).get(row.hostId) ?? "Someone";
  return c.json<GuestMeeting>(await toMeeting(c, next, host));
});

/** Emails the link to up to 20 people through the outbox (Brevo or Mailtrap). The password is included unless the host says not. */
guestRoutes.post("/v1/guest-meetings/:id/invite", async (c) => {
  const viewer = requireViewer(c);
  const row = await managedMeeting(c, viewer);
  const input = await parseBody(c, guestInviteInput);
  if (meetingState(row) === "ended") conflict("This meeting has ended.");
  const password = await passwordOf(c, row);
  // Guests can be anywhere: the zone by name and by offset, so "BST" is not read as British Summer Time.
  const when = row.startsAt ? ` It starts ${formatDateTime(row.startsAt)} (GMT+6).` : "";
  const text = [
    `${viewer.name} invited you to "${row.title}".${when}`,
    ...(input.note ? ["", input.note] : []),
    "",
    `Join: ${joinUrl(c, row.code)}`,
    ...(password && input.includePassword ? [`Password: ${password}`] : password ? ["The password comes from the host separately."] : []),
    ...(row.accessMode === "approval" ? ["", "The host will let you in when you ask to join."] : []),
    ...(row.startsAt ? ["", `Add to Google Calendar: ${calendarLink(row)}`] : []),
  ].join("\n");
  const db = c.var.db;
  const now = Date.now();
  const emails = [...new Set(input.emails)];
  await db.insert(schema.outbox).values(emails.map((to) => ({ id: newId("out"), channel: "email" as const, recipient: to, payload: { subject: `${viewer.name} invited you to a meeting: ${row.title}`, text }, status: "pending" as const, attempts: 0, nextAttemptAt: now, createdAt: now })));
  kickDispatcher(c.env, c.executionCtx);
  return c.json({ sent: emails.length });
});

/** A Google Calendar "add event" link, so no file attachment is needed. */
function calendarLink(row: MeetingRow): string {
  const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = row.startsAt as number;
  const end = row.endsAt ?? start + 3_600_000;
  const params = new URLSearchParams({ action: "TEMPLATE", text: row.title, dates: `${stamp(start)}/${stamp(end)}` });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
