import { schema } from "@big-brain/db";
import type { LeaveMe, LeavePreview, LeaveRequestDetail } from "@big-brain/types";
import { leaveAvailabilityQuery, leaveCalendarQuery, leaveMeQuery, leavePreviewQuery, leaveRequestInput, leaveRequestsQuery, leaveNoteInput } from "@big-brain/validation";
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { registerFileAccess } from "../../common/files";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { leaveAvailability } from "./availability";
import { historyOf, liveRequest, loadCalendar, toRequests } from "./queries";
import { balancesFor, evaluateRequest, loadTypes, todayKey, type RequestRow } from "./service";
import { checkRefs, describeLeave, history, leaveActivity, noticeItems, ONLY, run, superadminIds, wake } from "./write";

// Leave (docs/07-api, "Leave"): asking, withdrawing, cancelling and reading. Deciding is in routes-decide.ts,
// settings in routes-admin.ts. Every route checks the session; Superadmin routes check the level.
export const routes = new Hono<AppEnv>();

const req = schema.leaveRequests;

/** A leave attachment is read by the person and by Superadmins; a Superadmin opening someone else's is audited. */
registerFileAccess("leave", async (c, viewer, file) => {
  const row = await c.var.db.select().from(req).where(and(eq(req.attachmentFileId, file.id), isNull(req.deletedAt))).get();
  if (!row) return false;
  if (row.userId === viewer.id) return true;
  if (!isSuperadmin(viewer)) return false;
  const owner = await c.var.db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, row.userId)).get();
  await auditInsert(c.var.db, c, {
    actorId: viewer.id,
    action: "leave.attachment_viewed",
    target: { type: "leave", id: row.id, label: `${owner?.name ?? "Someone"}'s leave request` },
    details: `Opened the attachment on ${owner?.name ?? "someone"}'s leave request.`,
    metadata: { fileId: file.id },
  });
  return true;
});

routes.get("/v1/leave/me", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const { year = Number(todayKey().slice(0, 4)) } = parseQuery(c, leaveMeQuery);
  const rows = await db.select().from(req).where(and(eq(req.userId, viewer.id), isNull(req.deletedAt))).orderBy(desc(req.startOn)).limit(100).all();
  const [balances, requests] = await Promise.all([balancesFor(db, viewer.id, year), toRequests(c, db, viewer, rows)]);
  return c.json({ year, balances, requests } satisfies LeaveMe);
});

routes.get("/v1/leave/calendar", async (c) => {
  const viewer = requireViewer(c);
  const { from, to, entity } = parseQuery(c, leaveCalendarQuery);
  return c.json(await loadCalendar(c, c.var.db, viewer, from, to, entity));
});

routes.get("/v1/leave/availability", async (c) => {
  const viewer = requireViewer(c);
  const { userIds, from, to } = parseQuery(c, leaveAvailabilityQuery);
  return c.json(await leaveAvailability(c.var.db, viewer, userIds, from, to));
});

routes.get("/v1/leave/preview", async (c) => {
  const viewer = requireViewer(c);
  const q = parseQuery(c, leavePreviewQuery);
  const ev = await evaluateRequest(c.var.db, viewer.id, { typeId: q.typeId, start: q.start, end: q.end, part: q.part });
  return c.json({
    halfDays: ev.halfDays,
    leftHalfDays: ev.left,
    afterHalfDays: ev.after,
    overBalance: ev.type?.yearlyHalfDays != null && ev.after !== null && ev.after < 0,
    overlap: ev.overlap,
    problem: ev.problem,
  } satisfies LeavePreview);
});

routes.post("/v1/leave/requests", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const input = await parseBody(c, leaveRequestInput);
  const ev = await evaluateRequest(db, viewer.id, { typeId: input.typeId, start: input.start, end: input.end, part: input.part });
  if (ev.problem || !ev.type) invalid(ev.problem ?? "Pick a leave type from the list.", { [ev.field ?? "typeId"]: "invalid" });
  await checkRefs(db, viewer.id, viewer.id, input);
  const now = Date.now();
  const row: RequestRow = {
    id: newId("lvr", now),
    userId: viewer.id,
    typeId: input.typeId,
    startOn: input.start,
    endOn: input.end,
    part: input.part,
    halfDays: ev.halfDays,
    reason: input.reason,
    attachmentFileId: input.attachmentFileId ?? null,
    coverUserId: input.coverUserId ?? null,
    status: "pending",
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
    recordedBy: null,
    selfApproved: false,
    createdAt: now,
    updatedAt: now,
    createdBy: viewer.id,
    deletedAt: null,
    deletedBy: null,
  };
  const notices = await noticeItems(db, c, {
    recipientIds: await superadminIds(db),
    kind: "leave_requested",
    title: `${viewer.name} asked for ${describeLeave(ev.type, row)}`,
    body: input.reason,
    request: row,
    forApprovers: true,
    actorId: viewer.id,
  });
  const activity = await leaveActivity(db, c, "leave.requested", viewer.id, `asked for ${describeLeave(ev.type, row)}`, row.id);
  await run(db, [db.insert(req).values(row), history(db, row.id, "requested", null, { status: "pending", halfDays: row.halfDays }, viewer.id, now), ...notices, ...activity]);
  wake(c);
  return c.json((await toRequests(c, db, viewer, [row]))[0]);
});

routes.get("/v1/leave/requests", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const { status } = parseQuery(c, leaveRequestsQuery);
  const live = isNull(req.deletedAt);
  const pending = await db.select().from(req).where(and(live, eq(req.status, "pending"))).orderBy(req.startOn).limit(80).all();
  const decided =
    status === "pending"
      ? []
      : await db
          .select()
          .from(req)
          .where(and(live, status && status !== "decided" ? eq(req.status, status) : ne(req.status, "pending")))
          .orderBy(desc(req.createdAt))
          .limit(80)
          .all();
  return c.json(await toRequests(c, db, viewer, status && status !== "pending" ? decided : [...pending, ...decided]));
});

routes.get("/v1/leave/requests/:id", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await liveRequest(db, c.req.param("id"));
  const superadmin = isSuperadmin(viewer);
  if (!row || (row.userId !== viewer.id && !superadmin)) notFound("That leave request");
  const [[request], balances, history_] = await Promise.all([toRequests(c, db, viewer, [row]), balancesFor(db, row.userId, Number(row.startOn.slice(0, 4)), { all: superadmin }), historyOf(c, db, row)]);
  const others = superadmin ? (await loadCalendar(c, db, viewer, row.startOn, row.endOn)).entries.filter((e) => e.id !== row.id) : [];
  return c.json({ request, balances, overlapping: others, history: history_ } as LeaveRequestDetail);
});

routes.post("/v1/leave/requests/:id/withdraw", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await liveRequest(db, c.req.param("id"));
  if (!row || row.userId !== viewer.id) notFound("That leave request");
  if (row.status !== "pending") conflict("Only a pending request can be withdrawn. Cancel it instead if it was approved.");
  const now = Date.now();
  await run(db, [
    db.update(req).set({ status: "withdrawn", updatedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
    history(db, row.id, "withdrawn", { status: "pending" }, { status: "withdrawn" }, viewer.id, now),
  ]);
  return c.json((await toRequests(c, db, viewer, [{ ...row, status: "withdrawn", updatedAt: now }]))[0]);
});

/** How long after withdrawing the person can bring the same request back (the Undo window). */
const RESTORE_WINDOW_MS = 10 * 60 * 1000;

routes.post("/v1/leave/requests/:id/restore", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await liveRequest(db, c.req.param("id"));
  if (!row || row.userId !== viewer.id) notFound("That leave request");
  if (row.status !== "withdrawn") conflict("Only a request you just withdrew can be brought back. Ask for the leave again.");
  const last = await db.select().from(schema.leaveRequestHistory).where(eq(schema.leaveRequestHistory.requestId, row.id)).orderBy(desc(schema.leaveRequestHistory.changedAt), desc(schema.leaveRequestHistory.id)).limit(1).get();
  const was = last?.oldValue as { status?: string } | null;
  const forced = (last?.newValue as { offboarding?: boolean } | null)?.offboarding === true;
  if (!last || last.action !== "withdrawn" || last.changedBy !== viewer.id || forced || was?.status !== "pending") {
    conflict("This request was not withdrawn by you while pending, so it cannot be brought back. Ask for the leave again.");
  }
  const now = Date.now();
  if (now - last.changedAt > RESTORE_WINDOW_MS) conflict("Undo is only open for 10 minutes after withdrawing. Ask for the leave again.");
  const ev = await evaluateRequest(db, viewer.id, { typeId: row.typeId, start: row.startOn, end: row.endOn, part: row.part }, { ignoreId: row.id });
  if (ev.problem || !ev.type) {
    if (!ev.overlap && row.startOn < todayKey()) conflict("These days have already started, so the request cannot come back. Ask for the leave again with new dates.");
    conflict(`${ev.problem ?? "This leave type is no longer open."} Change the dates or ask for the leave again.`);
  }
  const next: RequestRow = { ...row, status: "pending", halfDays: ev.halfDays, updatedAt: now };
  const notices = await noticeItems(db, c, {
    recipientIds: await superadminIds(db),
    kind: "leave_requested",
    title: `${viewer.name} asked for ${describeLeave(ev.type, next)}`,
    body: row.reason,
    request: row,
    forApprovers: true,
    actorId: viewer.id,
  });
  const activity = await leaveActivity(db, c, "leave.requested", viewer.id, `asked again for ${describeLeave(ev.type, next)}`, row.id);
  await run(db, [
    db.update(req).set({ status: "pending", halfDays: ev.halfDays, updatedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "withdrawn"))),
    history(db, row.id, "restored", { status: "withdrawn" }, { status: "pending", halfDays: ev.halfDays }, viewer.id, now),
    ...notices,
    ...activity,
  ]);
  wake(c);
  return c.json((await toRequests(c, db, viewer, [next]))[0]);
});

routes.post("/v1/leave/requests/:id/cancel", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await liveRequest(db, c.req.param("id"));
  const superadmin = isSuperadmin(viewer);
  if (!row || (row.userId !== viewer.id && !superadmin)) notFound("That leave request");
  if (row.status !== "approved") conflict("Only approved leave can be cancelled. Withdraw a pending request instead.");
  const started = todayKey() >= row.startOn;
  if (row.userId === viewer.id && started && !superadmin) forbidden("This leave has started, so only a Superadmin can cancel it.");
  const { note } = await parseBody(c, leaveNoteInput);
  const now = Date.now();
  const type = (await loadTypes(db)).find((t) => t.id === row.typeId);
  const own = row.userId === viewer.id;
  const person = own ? viewer.name : ((await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, row.userId)).get())?.name ?? "Someone");
  const what = describeLeave(type ?? { name: "Leave" }, row);
  const audited = superadmin && (!own || started);
  const notices = own
    ? await noticeItems(db, c, { recipientIds: await superadminIds(db), kind: "leave_cancelled", title: `${person} cancelled their ${what}`, request: row, forApprovers: true, actorId: viewer.id })
    : await noticeItems(db, c, { recipientIds: [row.userId], kind: "leave_cancelled", title: `${viewer.name} cancelled your ${what}`, body: note ?? undefined, request: row, forApprovers: false, actorId: viewer.id });
  const activity = await leaveActivity(db, c, "leave.cancelled", viewer.id, own ? `cancelled their ${what}` : `cancelled ${person}'s ${what}`, row.id);
  const next = { ...row, status: "cancelled" as const, decisionNote: note?.trim() || null, updatedAt: now };
  await run(db, [
    db.update(req).set({ status: "cancelled", decisionNote: next.decisionNote, updatedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "approved"))),
    history(db, row.id, "cancelled", { status: "approved" }, { status: "cancelled", note: next.decisionNote }, viewer.id, now),
    ...(audited
      ? [auditInsert(db, c, { actorId: viewer.id, action: "leave.cancelled", target: { type: "leave", id: row.id, label: `${person}'s leave` }, details: `Cancelled ${own ? "their own" : `${person}'s`} approved ${what}; the days went back to the balance.` })]
      : []),
    ...notices,
    ...activity,
  ]);
  wake(c);
  return c.json((await toRequests(c, db, viewer, [next]))[0]);
});
