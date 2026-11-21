import { schema, type Db } from "@big-brain/db";
import type { PersonSalary, SalaryRecord } from "@big-brain/types";
import { salarySetInput } from "@big-brain/validation";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, notFound } from "../../common/errors";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { monthLock } from "./payroll-data";
import { monthName, monthOfDay, todayDhaka } from "./rules";

// A person's fixed monthly salary on their profile (finance v2 plan, section 4). Superadmins read
// and set anyone's; everyone else reads only their own. A change is a new `salaries` row; a second
// change for the same month replaces the first, which is kept soft-deleted. Amounts are never logged.
export const routes = new Hono<AppEnv>();

/** Current and earlier salaries, newest first (2 queries). */
async function personSalary(c: Context<AppEnv>, db: Db, userId: string): Promise<PersonSalary> {
  const rows = await db
    .select()
    .from(schema.salaries)
    .where(and(eq(schema.salaries.userId, userId), isNull(schema.salaries.deletedAt)))
    .orderBy(desc(schema.salaries.effectiveFrom))
    .all();
  const refs = await loadPersonRefs(db, apiOrigin(c), rows.map((r) => r.createdBy).filter((v): v is string => !!v));
  const history: SalaryRecord[] = rows.map((r) => ({
    id: r.id,
    monthlyPoisha: r.monthlyPoisha,
    effectiveFrom: monthOfDay(r.effectiveFrom),
    setBy: r.createdBy ? refOrPlaceholder(refs, r.createdBy) : null,
    setAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
  }));
  const today = todayDhaka();
  const current = history.find((h) => `${h.effectiveFrom}-01` <= today) ?? null;
  return { current, history };
}

routes.get("/v1/people/:id/salary", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const id = c.req.param("id");
  const own = id === viewer.id;
  if (!own && !isSuperadmin(viewer)) forbidden("Salaries are private. You can see only your own.");
  const person = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, id)).get();
  if (!person) notFound("That person");
  const body = await personSalary(c, db, id);
  if (!own) {
    await auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.record_viewed",
      target: { type: "person", id, label: person.name },
      details: `Viewed ${person.name}'s salary on their profile.`,
    });
  }
  return c.json(body);
});

routes.put("/v1/people/:id/salary", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can set salaries.");
  const db = c.var.db;
  const id = c.req.param("id");
  const person = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, id)).get();
  if (!person) notFound("That person");
  const input = await parseBody(c, salarySetInput);
  const lock = await monthLock(db, input.effectiveFrom);
  if (lock) conflict(`${monthName(input.effectiveFrom)} is closed, so a salary cannot start in it. Pick a later month, or reopen it from Finance, Months.`, { month: input.effectiveFrom });
  const from = `${input.effectiveFrom}-01`;
  const same = await db
    .select({ id: schema.salaries.id })
    .from(schema.salaries)
    .where(and(eq(schema.salaries.userId, id), eq(schema.salaries.effectiveFrom, from), isNull(schema.salaries.deletedAt)))
    .all();
  const now = Date.now();
  await db.batch([
    db.insert(schema.salaries).values({ id: newId("slr", now), userId: id, monthlyPoisha: input.monthlyPoisha, effectiveFrom: from, createdBy: viewer.id, createdAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.salary_changed",
      target: { type: "person", id, label: person.name },
      details: `${same.length > 0 ? "Changed" : "Set"} ${person.name}'s monthly salary from ${monthName(input.effectiveFrom)}.`,
      metadata: { effectiveFrom: input.effectiveFrom, replaced: same.map((r) => r.id) },
    }),
    ...same.map((r) => db.update(schema.salaries).set({ deletedAt: now, deletedBy: viewer.id }).where(eq(schema.salaries.id, r.id))),
  ]);
  return c.json(await personSalary(c, db, id));
});
