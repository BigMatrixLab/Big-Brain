import { schema, type Db } from "@big-brain/db";
import { fundCategoryInput, fundCreateInput, fundInput } from "@big-brain/validation";
import { LAB_GRANT_CATEGORIES, nextNumber } from "@big-brain/shared";
import { and, eq, inArray, isNull, like, ne, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono, type Context } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, notFound } from "../../common/errors";
import { apiOrigin } from "../../common/people";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { buildFunds } from "./fund-build";
import { requireFundRow, type FundRow } from "./queries";

// Create and edit funds and their categories (docs/07-api, "Finance"). Superadmin only.
// Each change writes its history row and an audit row in the same db.batch().
export const routes = new Hono<AppEnv>();

const ONLY_SUPERADMINS = "Only Superadmins can create or change funds.";

type FundBody = ReturnType<typeof fundInput.parse>;
type Batch = [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]];

/** Checks the people, project and code a fund body names (3 queries at most). */
async function checkFundRefs(db: Db, input: FundBody, fundId: string | null): Promise<void> {
  const people = [...new Set([...(input.piUserId ? [input.piUserId] : []), ...(input.raIds ?? [])])];
  if (people.length) {
    const found = await db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, people), eq(schema.users.status, "active"))).all();
    const ok = new Set(found.map((u) => u.id));
    if (input.piUserId && !ok.has(input.piUserId)) invalid("Pick the PI from active people, or type an outside PI's name.", { piUserId: "not_found" });
    if ((input.raIds ?? []).some((id) => !ok.has(id))) invalid("Pick RAs from active people in Big Brain.", { raIds: "not_found" });
  }
  if (input.projectId) {
    const project = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, input.projectId)).get();
    if (!project) invalid("Pick a project from the list.", { projectId: "not_found" });
  }
  const clash = await db
    .select({ id: schema.funds.id, name: schema.funds.name })
    .from(schema.funds)
    .where(and(eq(schema.funds.code, input.code), fundId ? ne(schema.funds.id, fundId) : undefined))
    .get();
  if (clash) conflict(`${clash.name} already uses the code ${input.code}. Pick another.`, { code: "taken" });
}

function fundColumns(input: FundBody) {
  return {
    name: input.name,
    code: input.code,
    type: input.type,
    source: input.source,
    entityScope: input.entityId,
    totalPoisha: input.totalPoisha,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    status: input.status,
    projectId: input.projectId || null,
    // A Big Brain PI wins over a typed name.
    piUserId: input.piUserId || null,
    piName: input.piUserId ? null : input.piName || null,
    awardId: input.awardId || null,
  };
}

/** Rows that replace a fund's tags and RAs. Link rows carry no history of their own; fund_history keeps old and new. */
function linkRows(db: Db, fundId: string, input: FundBody): BatchItem<"sqlite">[] {
  const items: BatchItem<"sqlite">[] = [db.delete(schema.fundTags).where(eq(schema.fundTags.fundId, fundId)), db.delete(schema.fundPeople).where(eq(schema.fundPeople.fundId, fundId))];
  const tags = [...new Set(input.tags)];
  if (tags.length) items.push(db.insert(schema.fundTags).values(tags.map((tag) => ({ fundId, tag }))));
  const ras = [...new Set(input.raIds ?? [])];
  if (ras.length) items.push(db.insert(schema.fundPeople).values(ras.map((userId, position) => ({ fundId, userId, role: "ra" as const, position }))));
  return items;
}

/** Numbers the fund's expenses that have none yet, oldest first, after the highest number with this code (one statement). */
async function numberExpenses(db: Db, fundId: string, code: string): Promise<{ item: BatchItem<"sqlite"> }> {
  const prefix = `EXP-${code}-`;
  const taken = await db.select({ no: schema.transactions.expenseNo }).from(schema.transactions).where(and(eq(schema.transactions.fundId, fundId), like(schema.transactions.expenseNo, `${prefix}%`))).all();
  const offset = nextNumber(taken.map((t) => t.no), prefix) - 1;
  const t = schema.transactions;
  const unnumbered = and(eq(t.fundId, fundId), eq(t.direction, "expense"), isNull(t.expenseNo));
  // Wrapped: an async function returning the query itself would run it (queries are thenables).
  const item = db
    .update(t)
    .set({
      // Rank among the rows this statement numbers: still empty, or given a number above the offset by it.
      // That set does not change while the statement runs, so the numbers stay unique.
      expenseNo: sql`${prefix} || printf('%03d', ${offset} + (
        SELECT count(*) FROM transactions t2
        WHERE t2.fund_id = ${fundId} AND t2.direction = 'expense'
          AND (t2.expense_no IS NULL OR (t2.expense_no LIKE ${`${prefix}%`} AND CAST(substr(t2.expense_no, ${prefix.length + 1}) AS INTEGER) > ${offset}))
          AND (t2.occurred_on, t2.created_at, t2.id) <= ("transactions"."occurred_on", "transactions"."created_at", "transactions"."id")
      ))`,
    })
    .where(unnumbered);
  return { item };
}

async function fundOut(c: Context<AppEnv>, row: FundRow) {
  const [fund] = await buildFunds(c.var.db, [row], apiOrigin(c));
  return fund;
}

routes.post("/v1/funds", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY_SUPERADMINS);
  const db = c.var.db;
  const input = await parseBody(c, fundCreateInput);
  await checkFundRefs(db, input, null);
  const names = input.categories?.length ? input.categories : input.tags.includes("lab_grant") ? LAB_GRANT_CATEGORIES.map((name) => ({ name, allocatedPoisha: null })) : [];
  const lower = names.map((n) => n.name.toLowerCase());
  if (new Set(lower).size !== lower.length) invalid("Give each category a different name.", { categories: "duplicate" });
  const now = Date.now();
  const id = newId("fund", now);
  const values = { id, ...fundColumns(input), createdAt: now, updatedAt: now, createdBy: viewer.id };
  const heads = names.map((n, position) => ({ id: newId("head", now + position), fundId: id, name: n.name, allocatedPoisha: n.allocatedPoisha ?? null, position }));
  const batch: BatchItem<"sqlite">[] = [
    db.insert(schema.funds).values(values),
    ...linkRows(db, id, input),
    db.insert(schema.fundHistory).values({ id: newId("fnh", now), fundId: id, action: "created", oldValue: null, newValue: { ...fundColumns(input), tags: input.tags, raIds: input.raIds ?? [] }, changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.fund_created", target: { type: "fund", id, label: input.name }, details: `Created the fund ${input.name} (${input.code}).`, metadata: { totalPoisha: input.totalPoisha } }),
  ];
  if (heads.length) batch.push(db.insert(schema.budgetHeads).values(heads));
  await db.batch(batch as Batch);
  return c.json(await fundOut(c, await requireFundRow(db, id, notFound)), 201);
});

routes.patch("/v1/funds/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY_SUPERADMINS);
  const db = c.var.db;
  const old = await requireFundRow(db, c.req.param("id"), notFound);
  const input = await parseBody(c, fundInput);
  await checkFundRefs(db, input, old.id);
  const [oldTags, oldRas] = await Promise.all([
    db.select({ tag: schema.fundTags.tag }).from(schema.fundTags).where(eq(schema.fundTags.fundId, old.id)).all(),
    db.select({ userId: schema.fundPeople.userId }).from(schema.fundPeople).where(eq(schema.fundPeople.fundId, old.id)).all(),
  ]);
  const now = Date.now();
  const next = fundColumns(input);
  const batch: BatchItem<"sqlite">[] = [
    db.update(schema.funds).set({ ...next, updatedAt: now }).where(eq(schema.funds.id, old.id)),
    ...linkRows(db, old.id, input),
    db.insert(schema.fundHistory).values({
      id: newId("fnh", now),
      fundId: old.id,
      action: "edited",
      oldValue: {
        name: old.name,
        code: old.code,
        type: old.type,
        source: old.source,
        entityScope: old.entityScope,
        totalPoisha: old.totalPoisha,
        startsOn: old.startsOn,
        endsOn: old.endsOn,
        status: old.status,
        projectId: old.projectId,
        piUserId: old.piUserId,
        piName: old.piName,
        awardId: old.awardId,
        tags: oldTags.map((t) => t.tag),
        raIds: oldRas.map((r) => r.userId),
      },
      newValue: { ...next, tags: input.tags, raIds: input.raIds ?? [] },
      changedBy: viewer.id,
      changedAt: now,
    }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.fund_edited",
      target: { type: "fund", id: old.id, label: input.name },
      details: `Edited the fund ${input.name}.`,
      metadata: { oldTotalPoisha: old.totalPoisha, newTotalPoisha: input.totalPoisha, oldCode: old.code, newCode: input.code },
    }),
  ];
  // Expenses recorded before the fund had a code get their numbers now.
  if (old.code !== input.code) batch.push((await numberExpenses(db, old.id, input.code)).item);
  await db.batch(batch as Batch);
  return c.json(await fundOut(c, await requireFundRow(db, old.id, notFound)));
});

// ---------- Categories (budget heads) ----------

async function activeHeads(db: Db, fundId: string) {
  return db.select().from(schema.budgetHeads).where(and(eq(schema.budgetHeads.fundId, fundId), isNull(schema.budgetHeads.deletedAt))).all();
}

function refuseDuplicate(heads: { id: string; name: string }[], name: string, exceptId?: string): void {
  if (heads.some((h) => h.id !== exceptId && h.name.toLowerCase() === name.toLowerCase())) conflict(`This fund already has a category called ${name}.`, { name: "taken" });
}

routes.post("/v1/funds/:id/categories", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY_SUPERADMINS);
  const db = c.var.db;
  const fund = await requireFundRow(db, c.req.param("id"), notFound);
  const input = await parseBody(c, fundCategoryInput);
  const heads = await activeHeads(db, fund.id);
  refuseDuplicate(heads, input.name);
  if (heads.length >= 20) conflict("A fund can have at most 20 categories. Remove one first.");
  const now = Date.now();
  const head = { id: newId("head", now), fundId: fund.id, name: input.name, allocatedPoisha: input.allocatedPoisha ?? null, position: heads.reduce((n, h) => Math.max(n, h.position + 1), 0) };
  await db.batch([
    db.insert(schema.budgetHeads).values(head),
    db.insert(schema.budgetHeadHistory).values({ id: newId("bhh", now), budgetHeadId: head.id, action: "created", oldValue: null, newValue: { name: head.name, allocatedPoisha: head.allocatedPoisha }, changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.category_changed", target: { type: "fund", id: fund.id, label: fund.name }, details: `Added the category ${head.name} to ${fund.name}.`, metadata: { budgetHeadId: head.id } }),
  ]);
  return c.json(await fundOut(c, fund), 201);
});

async function requireHead(db: Db, fundId: string, headId: string) {
  const head = await db.select().from(schema.budgetHeads).where(and(eq(schema.budgetHeads.id, headId), eq(schema.budgetHeads.fundId, fundId), isNull(schema.budgetHeads.deletedAt))).get();
  return head ?? notFound("That category");
}

routes.patch("/v1/funds/:id/categories/:categoryId", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY_SUPERADMINS);
  const db = c.var.db;
  const fund = await requireFundRow(db, c.req.param("id"), notFound);
  const old = await requireHead(db, fund.id, c.req.param("categoryId"));
  const input = await parseBody(c, fundCategoryInput);
  refuseDuplicate(await activeHeads(db, fund.id), input.name, old.id);
  const now = Date.now();
  const next = { name: input.name, allocatedPoisha: input.allocatedPoisha ?? null };
  await db.batch([
    db.update(schema.budgetHeads).set(next).where(eq(schema.budgetHeads.id, old.id)),
    db.insert(schema.budgetHeadHistory).values({ id: newId("bhh", now), budgetHeadId: old.id, action: "edited", oldValue: { name: old.name, allocatedPoisha: old.allocatedPoisha }, newValue: next, changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.category_changed",
      target: { type: "fund", id: fund.id, label: fund.name },
      details: old.name === next.name ? `Changed the limit of ${next.name} in ${fund.name}.` : `Renamed the category ${old.name} to ${next.name} in ${fund.name}.`,
      metadata: { budgetHeadId: old.id, oldAllocatedPoisha: old.allocatedPoisha, newAllocatedPoisha: next.allocatedPoisha },
    }),
  ]);
  return c.json(await fundOut(c, fund));
});

routes.delete("/v1/funds/:id/categories/:categoryId", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY_SUPERADMINS);
  const db = c.var.db;
  const fund = await requireFundRow(db, c.req.param("id"), notFound);
  const old = await requireHead(db, fund.id, c.req.param("categoryId"));
  const now = Date.now();
  // Soft remove: expenses already filed under it keep it; new expenses cannot pick it.
  await db.batch([
    db.update(schema.budgetHeads).set({ deletedAt: now, deletedBy: viewer.id }).where(eq(schema.budgetHeads.id, old.id)),
    db.insert(schema.budgetHeadHistory).values({ id: newId("bhh", now), budgetHeadId: old.id, action: "removed", oldValue: { name: old.name, allocatedPoisha: old.allocatedPoisha }, newValue: null, changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.category_changed", target: { type: "fund", id: fund.id, label: fund.name }, details: `Removed the category ${old.name} from ${fund.name}.`, metadata: { budgetHeadId: old.id, removed: true } }),
  ]);
  return c.json(await fundOut(c, fund));
});
