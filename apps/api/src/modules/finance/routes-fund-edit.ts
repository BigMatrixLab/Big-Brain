import { schema, type Db } from "@big-brain/db";
import type { BudgetHeadName, Fund } from "@big-brain/types";
import { fundInput } from "@big-brain/validation";
import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, notFound } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import { requireLevel, type Viewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { buildFunds, numberMissingExpenses, requireFundRow, SUPERADMIN_ONLY, type FundRow } from "./queries";

// Create a fund (grant) and change its details, people and budget per category (docs/07-api, "Finance").
// Superadmin only. Every change writes fund history and the audit log in the same batch.
export const routes = new Hono<AppEnv>();

export type FundBody = ReturnType<typeof fundInput.parse>;

/** The finance sheet's five categories, used as the heads of a new grant when none are given. */
const SHEET_HEADS: BudgetHeadName[] = ["RA salary", "Equipment", "Data collection", "Transportation", "Others"];

/** Refuses a taken code, an unknown project and people who are not active (up to 3 queries). */
async function checkRefs(db: Db, input: FundBody, fundId?: string): Promise<void> {
  if (input.code) {
    const taken = await db.select({ id: schema.funds.id }).from(schema.funds).where(eq(schema.funds.code, input.code)).get();
    if (taken && taken.id !== fundId) conflict(`The code ${input.code} is already used by another fund. Pick another.`, { code: "taken" });
  }
  if (input.projectId) {
    const project = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, input.projectId)).get();
    if (!project) invalid("Pick a project from the list.", { projectId: "not_found" });
  }
  const people = [...new Set([input.piUserId ?? "", ...(input.assistantIds ?? [])].filter(Boolean))];
  if (people.length) {
    const found = await db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, people), eq(schema.users.status, "active"))).all();
    if (found.length !== people.length) invalid("Pick the PI and assistants from the people list.", { people: "not_found" });
  }
}

/** The fund row's detail columns from the body. */
function detailColumns(input: FundBody) {
  return {
    name: input.name,
    type: input.type,
    source: input.source,
    entityScope: input.entityId,
    totalPoisha: input.totalPoisha,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    status: input.status ?? "active",
    code: input.code ?? null,
    projectId: input.projectId ?? null,
    piUserId: input.piUserId ?? null,
    piName: input.piUserId ? null : input.piName?.trim() || null,
    awardId: input.awardId?.trim() || null,
  };
}

type Salaries = Record<string, number | null | undefined>;

function snapshot(row: Omit<FundRow, "id" | "createdAt" | "updatedAt" | "createdBy">, assistantIds: readonly string[], salaries: Salaries = {}) {
  return { ...row, assistantIds: [...assistantIds], assistantSalaries: Object.fromEntries(assistantIds.map((id) => [id, salaries[id] ?? null])) };
}

/** One row per RA, in order, each with its own monthly salary (null when not set). */
function peopleRows(fundId: string, assistantIds: readonly string[], salaries: Salaries = {}) {
  return assistantIds.map((userId, position) => ({ fundId, userId, role: "ra" as const, position, monthlySalaryPoisha: salaries[userId] ?? null }));
}

async function respond(c: Context<AppEnv>, id: string): Promise<Fund> {
  const db = c.var.db;
  const [fund] = await buildFunds(db, [await requireFundRow(db, id, notFound)], { origin: new URL(c.req.url).origin });
  if (!fund) notFound("That fund");
  return fund;
}

/**
 * The statements that create a fund with its heads, people, history and audit row, for the caller's
 * batch, after checking the code, project and people (up to 3 queries). Exported through service.ts,
 * so the Fund tracker opens a fund in the same batch that approves its card.
 */
export async function createFundStatements(
  db: Db,
  c: Context<AppEnv>,
  viewer: Viewer,
  input: FundBody,
  audit: { action: "finance.fund_created" | "finance.opportunity_approved"; details: string },
): Promise<{ id: string; batch: BatchItem<"sqlite">[] }> {
  await checkRefs(db, input);
  const now = Date.now();
  const id = newId("fund", now);
  const columns = detailColumns(input);
  const assistants = input.assistantIds ?? [];
  const heads = (input.heads?.length ? input.heads : SHEET_HEADS.map((name) => ({ name, allocatedPoisha: 0 }))).map((h) => ({ id: newId("head", now), fundId: id, name: h.name, allocatedPoisha: h.allocatedPoisha }));
  const batch: BatchItem<"sqlite">[] = [
    db.insert(schema.funds).values({ id, ...columns, createdAt: now, updatedAt: now, createdBy: viewer.id }),
    db.insert(schema.budgetHeads).values(heads),
    db.insert(schema.budgetHeadHistory).values(heads.map((h) => ({ id: newId("bhh", now), budgetHeadId: h.id, action: "created", oldValue: null, newValue: { name: h.name, allocatedPoisha: h.allocatedPoisha }, changedBy: viewer.id, changedAt: now }))),
    db.insert(schema.fundHistory).values({ id: newId("fh", now), fundId: id, action: "created", oldValue: null, newValue: snapshot(columns, assistants, input.assistantSalaries), changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: audit.action, target: { type: "fund", id, label: input.name }, details: audit.details, metadata: { totalPoisha: input.totalPoisha } }),
  ];
  if (assistants.length) batch.push(db.insert(schema.fundPeople).values(peopleRows(id, assistants, input.assistantSalaries)));
  return { id, batch };
}

/** A fund as the API returns it, for responses after a write. */
export async function fundById(c: Context<AppEnv>, id: string): Promise<Fund> {
  return respond(c, id);
}

routes.post("/v1/funds", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const db = c.var.db;
  const input = await parseBody(c, fundInput);
  const { id, batch } = await createFundStatements(db, c, viewer, input, { action: "finance.fund_created", details: `Added the fund ${input.name}.` });
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return c.json(await respond(c, id));
});

routes.patch("/v1/funds/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const db = c.var.db;
  const old = await requireFundRow(db, c.req.param("id"), notFound);
  const input = await parseBody(c, fundInput);
  await checkRefs(db, input, old.id);
  const now = Date.now();
  const columns = detailColumns(input);
  const oldPeople = await db.select().from(schema.fundPeople).where(eq(schema.fundPeople.fundId, old.id)).all();
  const oldRas = oldPeople.filter((p) => p.role === "ra").sort((a, b) => a.position - b.position);
  const assistants = input.assistantIds ?? oldRas.map((p) => p.userId);
  const oldSalaries: Salaries = Object.fromEntries(oldRas.map((p) => [p.userId, p.monthlySalaryPoisha]));
  // Salaries left out: each RA who stays keeps the salary they had.
  const salaries: Salaries = input.assistantSalaries ?? oldSalaries;
  const batch: BatchItem<"sqlite">[] = [
    db.update(schema.funds).set({ ...columns, updatedAt: now }).where(eq(schema.funds.id, old.id)),
    db.insert(schema.fundHistory).values({
      id: newId("fh", now),
      fundId: old.id,
      action: "edited",
      oldValue: snapshot(old, oldRas.map((p) => p.userId), oldSalaries),
      newValue: snapshot(columns, assistants, salaries),
      changedBy: viewer.id,
      changedAt: now,
    }),
  ];
  // Assignments and their salaries are a list on the fund; the history row above keeps the old list.
  if (input.assistantIds || input.assistantSalaries) {
    batch.push(db.delete(schema.fundPeople).where(and(eq(schema.fundPeople.fundId, old.id), eq(schema.fundPeople.role, "ra"))));
    if (assistants.length) batch.push(db.insert(schema.fundPeople).values(peopleRows(old.id, assistants, salaries)));
  }
  const changedHeads: string[] = [];
  if (input.heads?.length) {
    const existing = await db.select().from(schema.budgetHeads).where(eq(schema.budgetHeads.fundId, old.id)).all();
    for (const h of input.heads) {
      const match = existing.find((e) => (h.id ? e.id === h.id : e.name === h.name));
      if (h.id && !match) invalid("That category is not in this fund. Reload and try again.", { heads: "not_found" });
      if (match) {
        if (match.allocatedPoisha === h.allocatedPoisha && match.name === h.name) continue;
        changedHeads.push(h.name);
        batch.push(
          db.update(schema.budgetHeads).set({ name: h.name, allocatedPoisha: h.allocatedPoisha }).where(eq(schema.budgetHeads.id, match.id)),
          db.insert(schema.budgetHeadHistory).values({ id: newId("bhh", now), budgetHeadId: match.id, action: "edited", oldValue: { name: match.name, allocatedPoisha: match.allocatedPoisha }, newValue: { name: h.name, allocatedPoisha: h.allocatedPoisha }, changedBy: viewer.id, changedAt: now }),
        );
      } else {
        const headId = newId("head", now);
        changedHeads.push(h.name);
        batch.push(
          db.insert(schema.budgetHeads).values({ id: headId, fundId: old.id, name: h.name, allocatedPoisha: h.allocatedPoisha }),
          db.insert(schema.budgetHeadHistory).values({ id: newId("bhh", now), budgetHeadId: headId, action: "created", oldValue: null, newValue: { name: h.name, allocatedPoisha: h.allocatedPoisha }, changedBy: viewer.id, changedAt: now }),
        );
      }
    }
  }
  // A new code numbers every expense that has none yet; numbers already given never change.
  if (columns.code) batch.push(...(await numberMissingExpenses(db, old.id, columns.code)));
  if (changedHeads.length) {
    const named = changedHeads.length === 1 ? `the budget head ${changedHeads[0]}` : `the budget heads ${changedHeads.slice(0, -1).join(", ")} and ${changedHeads[changedHeads.length - 1]}`;
    batch.push(...(await activityItems(db, c.env, { event: "finance.budget_head_changed", actorId: viewer.id, text: `changed ${named} in ${input.name}`, place: input.name, link: `/finance/fund/?id=${old.id}` })));
  }
  batch.push(
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.fund_edited",
      target: { type: "fund", id: old.id, label: input.name },
      details: `Changed the details of ${input.name}.`,
      metadata: { oldTotalPoisha: old.totalPoisha, newTotalPoisha: input.totalPoisha },
    }),
  );
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  if (changedHeads.length) kickDispatcher(c.env, c.executionCtx);
  return c.json(await respond(c, old.id));
});
