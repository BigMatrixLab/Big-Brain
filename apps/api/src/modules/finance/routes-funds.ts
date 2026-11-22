import { schema } from "@big-brain/db";
import { entityQuery } from "@big-brain/validation";
import type { BudgetHeadName, FinanceOverview, FundExport, FundSheet } from "@big-brain/types";
import { and, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { notFound } from "../../common/errors";
import { requireLevel } from "../../common/session";
import { parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { auditView, buildFunds, buildMonths, buildProjectSpending, closedMonthKeys, loadFundRows, loadTransactions, requireFundRow, SUPERADMIN_ONLY } from "./queries";
import { closedThroughOf, fundCsv, monthOfDay, shiftMonth, todayDhaka, windowMonths } from "./rules";

// Overview, funds, fund sheets and CSV export (docs/07-api, "Finance"). Superadmin only; every read is audited.
export const routes = new Hono<AppEnv>();

routes.get("/v1/finance/overview", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const { entity = "all" } = parseQuery(c, entityQuery);
  const db = c.var.db;
  const current = monthOfDay(todayDhaka());
  const window = windowMonths(current);
  const funds = await buildFunds(db, await loadFundRows(db, entity), { origin: new URL(c.req.url).origin });
  const months = await buildMonths(db, c, window, current, funds.map((f) => f.id));
  const pending = await db
    .select({ count: sql<number>`count(*)`, total: sql<number>`coalesce(sum(${schema.expenseRequests.amountPoisha}), 0)` })
    .from(schema.expenseRequests)
    .where(and(eq(schema.expenseRequests.status, "pending"), isNull(schema.expenseRequests.deletedAt), entity === "all" ? undefined : eq(schema.expenseRequests.entityId, entity)))
    .get();
  const byHead = new Map<BudgetHeadName, { name: BudgetHeadName; spentPoisha: number; allocatedPoisha: number }>();
  for (const head of funds.flatMap((f) => f.heads)) {
    const entry = byHead.get(head.name) ?? { name: head.name, spentPoisha: 0, allocatedPoisha: 0 };
    entry.spentPoisha += head.spentPoisha;
    entry.allocatedPoisha += head.allocatedPoisha;
    byHead.set(head.name, entry);
  }
  const received = funds.reduce((n, f) => n + f.receivedPoisha, 0);
  const spent = funds.reduce((n, f) => n + f.spentPoisha, 0);
  const monthSpend = (month: string) => months.find((m) => m.month === month)?.expensePoisha ?? 0;
  const body: FinanceOverview = {
    entity,
    receivedPoisha: received,
    spentPoisha: spent,
    balancePoisha: received - spent,
    spentThisMonthPoisha: monthSpend(current),
    spentLastMonthPoisha: monthSpend(shiftMonth(current, -1)),
    pendingRequests: Number(pending?.count ?? 0),
    pendingRequestsPoisha: Number(pending?.total ?? 0),
    funds,
    months,
    byHead: [...byHead.values()],
    byProject: await buildProjectSpending(db, funds.map((f) => f.id)),
    closedThrough: closedThroughOf(months),
  };
  await auditView(db, c, viewer, { type: "fund", id: "overview", label: "Finance overview" }, `Viewed the finance overview (${entity}).`);
  return c.json(body);
});

routes.get("/v1/funds", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const { entity } = parseQuery(c, entityQuery);
  const db = c.var.db;
  const funds = await buildFunds(db, await loadFundRows(db, entity), { origin: new URL(c.req.url).origin });
  await auditView(db, c, viewer, { type: "fund", id: "all", label: "All funds" }, "Viewed the list of funds.");
  return c.json(funds);
});

async function sheetFor(c: Parameters<typeof loadTransactions>[1], fundId: string): Promise<FundSheet> {
  const db = c.var.db;
  const row = await requireFundRow(db, fundId, notFound);
  const [fund] = await buildFunds(db, [row], { origin: new URL(c.req.url).origin });
  if (!fund) notFound("That fund");
  const transactions = await loadTransactions(db, c, eq(schema.transactions.fundId, fundId));
  return { fund, transactions, closedMonths: await closedMonthKeys(db) };
}

routes.get("/v1/funds/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const sheet = await sheetFor(c, c.req.param("id"));
  await auditView(c.var.db, c, viewer, { type: "fund", id: sheet.fund.id, label: sheet.fund.name }, `Viewed the fund sheet for ${sheet.fund.name}.`);
  return c.json(sheet);
});

routes.get("/v1/funds/:id/export", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const sheet = await sheetFor(c, c.req.param("id"));
  const slug = sheet.fund.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const body: FundExport = { fileName: `${slug}-${todayDhaka()}.csv`, csv: fundCsv(sheet) };
  await auditView(c.var.db, c, viewer, { type: "fund", id: sheet.fund.id, label: sheet.fund.name }, `Exported the fund sheet for ${sheet.fund.name} as CSV.`);
  return c.json(body);
});
