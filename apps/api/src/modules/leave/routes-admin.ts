import { schema, type Db } from "@big-brain/db";
import type { Holiday, LeavePersonSettings, LeaveType } from "@big-brain/types";
import { holidayInput, holidaysQuery, leaveAdjustmentInput, leaveEligibilityInput, leaveTypeInput, leaveTypeUpdate } from "@big-brain/validation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, notFound } from "../../common/errors";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { toHoliday } from "./queries";
import { balancesFor, loadHolidayRows, loadTypes, toType, todayKey } from "./service";
import { activePerson, ONLY, run } from "./write";

// Leave settings (docs/07-api, "Leave"): types, holidays, balance adjustments and eligibility.
// Everyone signed in can read types and holidays; every change is Superadmin only and audited.
export const routes = new Hono<AppEnv>();

const defaultYear = () => Number(todayKey().slice(0, 4));

async function personSettings(c: Context<AppEnv>, db: Db, userId: string, year: number): Promise<LeavePersonSettings> {
  const [balances, eligible, adjustments, types] = await Promise.all([
    balancesFor(db, userId, year, { all: true }),
    db.select().from(schema.leaveEligibility).where(eq(schema.leaveEligibility.userId, userId)).all(),
    db
      .select()
      .from(schema.leaveAdjustments)
      .where(and(eq(schema.leaveAdjustments.userId, userId), eq(schema.leaveAdjustments.year, year)))
      .orderBy(desc(schema.leaveAdjustments.createdAt))
      .all(),
    loadTypes(db),
  ]);
  const refs = await loadPersonRefs(db, apiOrigin(c), [userId, ...adjustments.map((a) => a.createdBy)]);
  return {
    person: refOrPlaceholder(refs, userId),
    year,
    balances,
    eligibleTypeIds: eligible.map((e) => e.typeId),
    adjustments: adjustments.map((a) => {
      const type = types.find((t) => t.id === a.typeId);
      return {
        id: a.id,
        type: { id: a.typeId, name: type?.name ?? "Leave", code: type?.code ?? "leave" },
        year: a.year,
        halfDays: a.halfDays,
        note: a.note,
        by: refOrPlaceholder(refs, a.createdBy),
        at: new Date(a.createdAt).toISOString(),
      };
    }),
  };
}

// ---------- Types ----------

routes.get("/v1/leave/types", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const types = await loadTypes(db);
  if (isSuperadmin(viewer)) return c.json(types.map(toType) satisfies LeaveType[]);
  const eligible = new Set((await db.select().from(schema.leaveEligibility).where(eq(schema.leaveEligibility.userId, viewer.id)).all()).map((e) => e.typeId));
  return c.json(types.filter((t) => t.retiredAt === null && (!t.needsEligibility || eligible.has(t.id))).map(toType) satisfies LeaveType[]);
});

routes.post("/v1/leave/types", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const input = await parseBody(c, leaveTypeInput);
  const types = await loadTypes(db);
  if (types.some((t) => t.code === input.code)) conflict("A leave type with that code already exists. Pick another code.", { code: "taken" });
  const now = Date.now();
  const row = {
    id: newId("lvt", now),
    ...input,
    position: Math.max(0, ...types.map((t) => t.position)) + 1,
    retiredAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: viewer.id,
  };
  await run(db, [
    db.insert(schema.leaveTypes).values(row),
    auditInsert(db, c, { actorId: viewer.id, action: "leave.type_changed", target: { type: "leave", id: row.id, label: `${row.name} leave` }, details: `Added the leave type ${row.name}.` }),
  ]);
  return c.json(toType({ ...row, retiredAt: null }));
});

routes.patch("/v1/leave/types/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const old = await db.select().from(schema.leaveTypes).where(eq(schema.leaveTypes.id, c.req.param("id"))).get();
  if (!old) notFound("That leave type");
  const { retired, ...input } = await parseBody(c, leaveTypeUpdate);
  const now = Date.now();
  const set = { ...input, ...(retired === undefined ? {} : { retiredAt: retired ? (old.retiredAt ?? now) : null }), updatedAt: now };
  const changed = Object.keys({ ...input, ...(retired === undefined ? {} : { retired }) });
  await run(db, [
    db.update(schema.leaveTypes).set(set).where(eq(schema.leaveTypes.id, old.id)),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "leave.type_changed",
      target: { type: "leave", id: old.id, label: `${old.name} leave` },
      details: retired === true ? `Retired the leave type ${old.name}.` : retired === false ? `Brought back the leave type ${old.name}.` : `Changed the leave type ${old.name} (${changed.join(", ") || "no fields"}).`,
      metadata: { changed },
    }),
  ]);
  return c.json(toType({ ...old, ...set }));
});

// ---------- Holidays ----------

routes.get("/v1/leave/holidays", async (c) => {
  requireViewer(c);
  const { year = defaultYear() } = parseQuery(c, holidaysQuery);
  return c.json((await loadHolidayRows(c.var.db, `${year}-01-01`, `${year}-12-31`)).map(toHoliday) satisfies Holiday[]);
});

async function liveHoliday(db: Db, id: string) {
  return (await db.select().from(schema.holidays).where(and(eq(schema.holidays.id, id), isNull(schema.holidays.deletedAt))).get()) ?? notFound("That holiday");
}

routes.post("/v1/leave/holidays", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const input = await parseBody(c, holidayInput);
  const now = Date.now();
  const row = { id: newId("hol", now), day: input.day, name: input.name, entityScope: input.entityId ?? null, createdAt: now, updatedAt: now, createdBy: viewer.id, deletedAt: null, deletedBy: null };
  await run(db, [
    db.insert(schema.holidays).values(row),
    auditInsert(db, c, { actorId: viewer.id, action: "leave.holiday_changed", target: { type: "leave", id: row.id, label: row.name }, details: `Added the holiday ${row.name} on ${row.day}.` }),
  ]);
  return c.json(toHoliday(row));
});

routes.patch("/v1/leave/holidays/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const old = await liveHoliday(db, c.req.param("id"));
  const input = await parseBody(c, holidayInput);
  const set = { day: input.day, name: input.name, entityScope: input.entityId ?? null, updatedAt: Date.now() };
  await run(db, [
    db.update(schema.holidays).set(set).where(eq(schema.holidays.id, old.id)),
    auditInsert(db, c, { actorId: viewer.id, action: "leave.holiday_changed", target: { type: "leave", id: old.id, label: set.name }, details: `Changed the holiday ${old.name} (${old.day}) to ${set.name} on ${set.day}.` }),
  ]);
  return c.json(toHoliday({ ...old, ...set }));
});

/** Soft delete: the holiday row stays, with who removed it and when. */
routes.delete("/v1/leave/holidays/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const old = await liveHoliday(db, c.req.param("id"));
  const now = Date.now();
  await run(db, [
    db.update(schema.holidays).set({ deletedAt: now, deletedBy: viewer.id, updatedAt: now }).where(eq(schema.holidays.id, old.id)),
    auditInsert(db, c, { actorId: viewer.id, action: "leave.holiday_changed", target: { type: "leave", id: old.id, label: old.name }, details: `Removed the holiday ${old.name} on ${old.day}.` }),
  ]);
  return c.body(null, 204);
});

// ---------- Balances and eligibility, per person ----------

routes.get("/v1/leave/people/:id", async (c) => {
  requireLevel(c, "superadmin", ONLY);
  const { year = defaultYear() } = parseQuery(c, holidaysQuery);
  const id = c.req.param("id");
  await activePerson(c.var.db, id, "userId");
  return c.json(await personSettings(c, c.var.db, id, year));
});

routes.post("/v1/leave/adjustments", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const input = await parseBody(c, leaveAdjustmentInput);
  const person = await activePerson(db, input.userId, "userId");
  const type = (await loadTypes(db)).find((t) => t.id === input.typeId);
  if (!type) invalid("Pick a leave type from the list.", { typeId: "not_found" });
  const now = Date.now();
  const days = `${input.halfDays > 0 ? "+" : ""}${input.halfDays / 2}`;
  await run(db, [
    db.insert(schema.leaveAdjustments).values({ id: newId("lva", now), userId: person.id, typeId: type.id, year: input.year, halfDays: input.halfDays, note: input.note, createdBy: viewer.id, createdAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "leave.adjusted",
      target: { type: "person", id: person.id, label: person.name },
      details: `Adjusted ${person.name}'s ${type.name.toLowerCase()} leave for ${input.year} by ${days} days: ${input.note}`,
      metadata: { typeId: type.id, year: input.year, halfDays: input.halfDays },
    }),
  ]);
  return c.json(await personSettings(c, db, person.id, input.year));
});

routes.put("/v1/leave/eligibility", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const input = await parseBody(c, leaveEligibilityInput);
  const person = await activePerson(db, input.userId, "userId");
  const type = (await loadTypes(db)).find((t) => t.id === input.typeId);
  if (!type) invalid("Pick a leave type from the list.", { typeId: "not_found" });
  if (!type.needsEligibility) invalid(`${type.name} leave is open to everyone, so there is nothing to turn on.`, { typeId: "not_gated" });
  const t = schema.leaveEligibility;
  const now = Date.now();
  await run(db, [
    input.eligible
      ? db.insert(t).values({ userId: person.id, typeId: type.id, grantedBy: viewer.id, grantedAt: now }).onConflictDoNothing()
      : db.delete(t).where(and(eq(t.userId, person.id), eq(t.typeId, type.id))),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "leave.eligibility_changed",
      target: { type: "person", id: person.id, label: person.name },
      details: `${input.eligible ? "Turned on" : "Turned off"} ${type.name.toLowerCase()} leave for ${person.name}.`,
    }),
  ]);
  return c.json(await personSettings(c, db, person.id, defaultYear()));
});
