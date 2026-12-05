import { schema, type Db } from "@big-brain/db";
import { leaveDaysLabel, leaveYearOf } from "@big-brain/shared";
import { leaveDeclineInput, leaveNoteInput, leaveRecordInput } from "@big-brain/validation";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { liveRequest, toRequests } from "./queries";
import { evaluateRequest, halfDaysInYear, balancesFor, entitiesOf, holidayDaysFor, loadHolidayRows, loadTypes, type RequestRow } from "./service";
import { activePerson, checkRefs, describeLeave, history, leaveActivity, noticeItems, ONLY, run, superadminIds, wake } from "./write";

// Superadmin decisions on leave: approve, decline, and record leave for someone (docs/07-api, "Leave").
export const routes = new Hono<AppEnv>();

const req = schema.leaveRequests;

async function pendingRow(db: Db, id: string): Promise<RequestRow> {
  const row = await liveRequest(db, id);
  if (!row) notFound("That leave request");
  if (row.status !== "pending") conflict(`This request was already ${row.status}. Reload to see the latest.`);
  return row;
}

routes.post("/v1/leave/requests/:id/approve", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const row = await pendingRow(db, c.req.param("id"));
  const { note } = await parseBody(c, leaveNoteInput);
  const own = row.userId === viewer.id;
  // A Superadmin cannot approve their own request unless they are the only Superadmin.
  if (own && (await superadminIds(db)).some((id) => id !== viewer.id)) forbidden("You cannot approve your own request. Another Superadmin has to.");
  const types = await loadTypes(db);
  const type = types.find((t) => t.id === row.typeId);
  const person = await activePerson(db, row.userId, "userId", "This person is no longer active.");
  // The balance may have changed since it was asked: check it again, year by year.
  if (type && type.yearlyHalfDays !== null) {
    const holidays = holidayDaysFor(await loadHolidayRows(db, row.startOn, row.endOn), (await entitiesOf(db, [row.userId])).get(row.userId) ?? []);
    for (let year = leaveYearOf(row.startOn); year <= leaveYearOf(row.endOn); year++) {
      const asked = halfDaysInYear(row, year, holidays, type.counts);
      const left = (await balancesFor(db, row.userId, year, { all: true })).find((b) => b.type.id === type.id)?.leftHalfDays ?? 0;
      if (asked > left) conflict(`${row.userId === viewer.id ? "You have" : `${person.name} has`} ${leaveDaysLabel(Math.max(0, left))} of ${type.name.toLowerCase()} leave left and this asks for ${leaveDaysLabel(asked)}. Add days under Settings first.`);
    }
  }
  const now = Date.now();
  const what = describeLeave(type ?? { name: "Leave" }, row);
  const notices = await noticeItems(db, c, {
    recipientIds: [row.userId],
    kind: "leave_decided",
    title: `${viewer.name} approved your ${what}`,
    body: note ?? undefined,
    request: row,
    forApprovers: false,
    actorId: viewer.id,
  });
  const activity = await leaveActivity(db, c, "leave.approved", viewer.id, own ? `approved their own ${what}` : `approved ${person.name}'s ${what}`, row.id);
  const next = { ...row, status: "approved" as const, decidedBy: viewer.id, decidedAt: now, decisionNote: note?.trim() || null, selfApproved: own, updatedAt: now };
  await run(db, [
    db.update(req).set({ status: "approved", decidedBy: viewer.id, decidedAt: now, decisionNote: next.decisionNote, selfApproved: own, updatedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
    history(db, row.id, "approved", { status: "pending" }, { status: "approved", selfApproved: own }, viewer.id, now),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "leave.approved",
      target: { type: "leave", id: row.id, label: `${person.name}'s leave` },
      details: own ? `Approved their own ${what} (the only Superadmin).` : `Approved ${person.name}'s ${what}.`,
      metadata: { selfApproved: own },
    }),
    ...notices,
    ...activity,
  ]);
  wake(c);
  return c.json((await toRequests(c, db, viewer, [next]))[0]);
});

routes.post("/v1/leave/requests/:id/decline", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const row = await pendingRow(db, c.req.param("id"));
  const { note } = await parseBody(c, leaveDeclineInput);
  if (row.userId === viewer.id) forbidden("You cannot decline your own request. Withdraw it instead.");
  const type = (await loadTypes(db)).find((t) => t.id === row.typeId);
  const person = await activePerson(db, row.userId, "userId", "This person is no longer active.");
  const now = Date.now();
  const what = describeLeave(type ?? { name: "Leave" }, row);
  const notices = await noticeItems(db, c, {
    recipientIds: [row.userId],
    kind: "leave_decided",
    title: `${viewer.name} declined your ${what}`,
    body: note,
    request: row,
    forApprovers: false,
    actorId: viewer.id,
  });
  const activity = await leaveActivity(db, c, "leave.declined", viewer.id, `declined ${person.name}'s ${what}`, row.id);
  const next = { ...row, status: "declined" as const, decidedBy: viewer.id, decidedAt: now, decisionNote: note, updatedAt: now };
  await run(db, [
    db.update(req).set({ status: "declined", decidedBy: viewer.id, decidedAt: now, decisionNote: note, updatedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
    history(db, row.id, "declined", { status: "pending" }, { status: "declined", note }, viewer.id, now),
    auditInsert(db, c, { actorId: viewer.id, action: "leave.declined", target: { type: "leave", id: row.id, label: `${person.name}'s leave` }, details: `Declined ${person.name}'s ${what}.` }),
    ...notices,
    ...activity,
  ]);
  wake(c);
  return c.json((await toRequests(c, db, viewer, [next]))[0]);
});

/** Leave taken without asking first: approved at once, for someone else. */
routes.post("/v1/leave/records", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const input = await parseBody(c, leaveRecordInput);
  if (input.userId === viewer.id) invalid("Ask for your own leave and have another Superadmin approve it.", { userId: "self" });
  const person = await activePerson(db, input.userId, "userId");
  const ev = await evaluateRequest(db, person.id, { typeId: input.typeId, start: input.start, end: input.end, part: input.part }, { allowPast: true });
  if (ev.problem || !ev.type) invalid(ev.problem ?? "Pick a leave type from the list.", { [ev.field ?? "typeId"]: "invalid" });
  await checkRefs(db, viewer.id, person.id, input);
  const now = Date.now();
  const row: RequestRow = {
    id: newId("lvr", now),
    userId: person.id,
    typeId: input.typeId,
    startOn: input.start,
    endOn: input.end,
    part: input.part,
    halfDays: ev.halfDays,
    reason: input.reason,
    attachmentFileId: input.attachmentFileId ?? null,
    coverUserId: input.coverUserId ?? null,
    status: "approved",
    decidedBy: viewer.id,
    decidedAt: now,
    decisionNote: null,
    recordedBy: viewer.id,
    selfApproved: false,
    createdAt: now,
    updatedAt: now,
    createdBy: viewer.id,
    deletedAt: null,
    deletedBy: null,
  };
  const what = describeLeave(ev.type, row);
  const notices = await noticeItems(db, c, {
    recipientIds: [person.id],
    kind: "leave_decided",
    title: `${viewer.name} recorded ${what} for you`,
    body: input.reason,
    request: row,
    forApprovers: false,
    actorId: viewer.id,
  });
  const activity = await leaveActivity(db, c, "leave.recorded", viewer.id, `recorded ${what} for ${person.name}`, row.id);
  await run(db, [
    db.insert(req).values(row),
    history(db, row.id, "recorded", null, { status: "approved", halfDays: row.halfDays }, viewer.id, now),
    auditInsert(db, c, { actorId: viewer.id, action: "leave.recorded", target: { type: "leave", id: row.id, label: `${person.name}'s leave` }, details: `Recorded ${what} for ${person.name}.` }),
    ...notices,
    ...activity,
  ]);
  wake(c);
  return c.json((await toRequests(c, db, viewer, [row]))[0]);
});
