import { schema, type Db } from "@big-brain/db";
import { EXPENSE_CATEGORY_LABEL, formatTaka, headOfCategory, REQUEST_CATEGORIES } from "@big-brain/shared";
import { expenseRequestInput, expenseRequestQuery } from "@big-brain/validation";
import type { BudgetHeadName, EntityId, ExpenseRequestFormOptions } from "@big-brain/types";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { activityItems } from "../../common/activity";
import { conflict, invalid, notFound } from "../../common/errors";
import { notifyItems, kickDispatcher } from "../../common/notify";
import { hasLevel, isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer, type Viewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { auditView, loadRequests, matchesEntity } from "./queries";
import { resolveReceipt } from "./receipts";
import { MAX_REQUEST_POISHA, nextRequestStatus, requestReference, todayDhaka } from "./rules";

// Expense requests: the requester's side, and Superadmin lists (docs/07-api, "Finance").
export const routes = new Hono<AppEnv>();

const req = schema.expenseRequests;
const FORM_HEADS: BudgetHeadName[] = ["Travel", "Equipment", "Software", "Office", "Field work"];
const STATUS_RANK = { pending: 0, approved: 1, rejected: 2, paid: 3 } as const;

/** The viewer's entity ids, first one is their home entity. */
async function entitiesOf(db: Db, userId: string): Promise<EntityId[]> {
  const rows = await db.select({ id: schema.userEntities.entityId }).from(schema.userEntities).where(eq(schema.userEntities.userId, userId)).orderBy(schema.userEntities.entityId).all();
  return rows.map((r) => r.id as EntityId);
}

/** Active projects the person may charge: all for Admins and Superadmins, their own otherwise. */
async function projectsFor(db: Db, viewer: Viewer, home: EntityId): Promise<ExpenseRequestFormOptions["projects"]> {
  const { projects, projectMembers } = schema;
  const active = and(isNull(projects.archivedAt), eq(projects.status, "active"));
  const select = db.select({ id: projects.id, name: projects.name, scope: projects.entityScope }).from(projects);
  const rows = hasLevel(viewer, "admin")
    ? await select.where(active).orderBy(projects.name).all()
    : await select
        .innerJoin(projectMembers, and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, viewer.id), isNull(projectMembers.removedAt)))
        .where(active)
        .orderBy(projects.name)
        .all();
  return rows.map((r) => ({ id: r.id, name: r.name, entityId: r.scope === "both" ? home : r.scope }));
}

routes.get("/v1/me/expense-requests/options", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const [home = "solutions"] = await entitiesOf(db, viewer.id);
  const body: ExpenseRequestFormOptions = { projects: await projectsFor(db, viewer, home), categories: [...REQUEST_CATEGORIES], heads: FORM_HEADS };
  return c.json(body);
});

routes.get("/v1/me/expense-requests", async (c) => {
  const viewer = requireViewer(c);
  const rows = await loadRequests(c.var.db, c, and(eq(req.requesterId, viewer.id), isNull(req.deletedAt)));
  return c.json(rows.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)));
});

routes.post("/v1/me/expense-requests", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const input = await parseBody(c, expenseRequestInput);
  if (input.amountPoisha > MAX_REQUEST_POISHA) invalid("Requests above ৳5,00,000 go through a fund expense, not a request.", { amountPoisha: "max" });
  if (input.expenseDate > todayDhaka()) invalid("The date cannot be in the future.", { expenseDate: "future" });
  const [home = "solutions"] = await entitiesOf(db, viewer.id);
  const project = input.projectId ? (await projectsFor(db, viewer, home)).find((p) => p.id === input.projectId) : undefined;
  if (input.projectId && !project) invalid("Pick one of your projects.", { projectId: "not_member" });
  const projectOther = project ? null : (input.projectOther ?? "").trim();
  const forWhat = project ? project.name : `Other: ${projectOther}`;

  const now = Date.now();
  const receipt = await resolveReceipt(db, viewer, input.receipt, "expense", now);
  const last = await db.select({ n: sql<number>`coalesce(max(cast(substr(${req.reference}, 5) as integer)), 0)` }).from(req).get();
  const number = Number(last?.n ?? 0) + 1;
  const id = `exp_${number}`;
  const reference = requestReference(number);
  const superadmins = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.permissionLevel, "superadmin"), eq(schema.users.status, "active"))).all();
  const notify = await notifyItems(db, c.env, {
    recipientIds: superadmins.map((s) => s.id),
    kind: "expense_submitted",
    title: `${viewer.name} sent an expense request for ${formatTaka(input.amountPoisha)}`,
    body: `${input.purpose} (${EXPENSE_CATEGORY_LABEL[input.category]}, ${forWhat})`,
    link: `/finance/requests/?id=${id}`,
    actorId: viewer.id,
    push: true,
  });
  const activity = await activityItems(db, c.env, {
    event: "finance.expense_submitted",
    actorId: viewer.id,
    text: `submitted an expense request of ${formatTaka(input.amountPoisha)} for ${forWhat}`,
    place: forWhat,
    link: `/finance/requests/?id=${id}`,
  });
  const batch: BatchItem<"sqlite">[] = [];
  if (receipt.insert) batch.push(receipt.insert);
  batch.push(
    db.insert(req).values({
      id,
      reference,
      requesterId: viewer.id,
      entityId: project?.entityId ?? home,
      amountPoisha: input.amountPoisha,
      purpose: input.purpose,
      spentOn: input.expenseDate,
      projectId: project?.id ?? null,
      projectOther,
      category: input.category,
      suggestedHead: input.suggestedHead ?? headOfCategory(input.category),
      receiptFileId: receipt.fileId,
      status: "pending",
      submittedAt: now,
    }),
    db.insert(schema.expenseRequestHistory).values({ id: newId("erh", now), expenseRequestId: id, action: "submitted", actorId: viewer.id, comment: null, at: now }),
    ...notify,
    ...activity,
  );
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  kickDispatcher(c.env, c.executionCtx);
  const [row] = await loadRequests(db, c, eq(req.id, id));
  return c.json(row);
});

/** The viewer's own request, including withdrawn ones when `withdrawn` is true. Others get not_found. */
async function ownRow(db: Db, viewer: Viewer, id: string, withdrawn: boolean) {
  const row = await db.select().from(req).where(eq(req.id, id)).get();
  if (!row || row.requesterId !== viewer.id || (!withdrawn && row.deletedAt)) notFound("That expense request");
  return row;
}

routes.delete("/v1/me/expense-requests/:id", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await ownRow(db, viewer, c.req.param("id"), false);
  if (!nextRequestStatus(row.status, "withdraw")) conflict(`${row.reference} is already ${row.status} and can no longer be withdrawn.`);
  const now = Date.now();
  await db.batch([
    db.update(req).set({ deletedAt: now, deletedBy: viewer.id }).where(eq(req.id, row.id)),
    db.insert(schema.expenseRequestHistory).values({ id: newId("erh", now), expenseRequestId: row.id, action: "withdrawn", actorId: viewer.id, comment: null, at: now }),
  ]);
  return c.body(null, 204);
});

routes.post("/v1/me/expense-requests/:id/restore", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await ownRow(db, viewer, c.req.param("id"), true);
  if (row.deletedAt) {
    const now = Date.now();
    await db.batch([
      db.update(req).set({ deletedAt: null, deletedBy: null }).where(eq(req.id, row.id)),
      db.insert(schema.expenseRequestHistory).values({ id: newId("erh", now), expenseRequestId: row.id, action: "restored", actorId: viewer.id, comment: null, at: now }),
    ]);
  }
  const [out] = await loadRequests(db, c, eq(req.id, row.id));
  return c.json(out);
});

routes.get("/v1/expense-requests", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can see everyone's expense requests.");
  const query = parseQuery(c, expenseRequestQuery);
  const where: SQL[] = [isNull(req.deletedAt)];
  if (query.status) where.push(eq(req.status, query.status));
  if (query.entity && query.entity !== "all") where.push(eq(req.entityId, query.entity));
  if (query.project) where.push(eq(req.projectId, query.project));
  const rows = await loadRequests(c.var.db, c, and(...where));
  await auditView(c.var.db, c, viewer, { type: "expense", id: "all", label: "Expense requests" }, "Viewed the expense requests list.");
  return c.json(rows.filter((r) => matchesEntity(r.entityId, query.entity)).sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || b.submittedAt.localeCompare(a.submittedAt)));
});

routes.get("/v1/expense-requests/:id", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const [row] = await loadRequests(db, c, and(eq(req.id, c.req.param("id")), isNull(req.deletedAt)));
  if (!row) notFound("That expense request");
  if (row.requester.id !== viewer.id) {
    if (!isSuperadmin(viewer)) notFound("That expense request");
    await auditView(db, c, viewer, { type: "expense", id: row.id, label: row.reference }, `Opened expense request ${row.reference} from ${row.requester.name}.`);
  }
  return c.json(row);
});
