import { schema } from "@big-brain/db";
import { entityQuery, financeOverviewQuery } from "@big-brain/validation";
import { categoryBreakdown, matchesPortfolioFilter, portfolioKeyFigures, portfolioRow, portfolioTotals } from "@big-brain/shared";
import type { FinanceOverview, FundExport, FundSheet } from "@big-brain/types";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { notFound } from "../../common/errors";
import { apiOrigin } from "../../common/people";
import { requireLevel } from "../../common/session";
import { parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { buildFundSheets, buildFunds } from "./fund-build";
import { auditView, buildMonths, closedMonthKeys, loadFundRows, loadTransactions, requireFundRow, SUPERADMIN_ONLY } from "./queries";
import { closedThroughOf, fundCsv, monthOfDay, shiftMonth, todayDhaka, windowMonths } from "./rules";

// Overview, funds, fund sheets and CSV export (docs/07-api, "Finance"). Superadmin only; every read is audited.
export const routes = new Hono<AppEnv>();

routes.get("/v1/finance/overview", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const { entity = "all", tag = "all", status = "all" } = parseQuery(c, financeOverviewQuery);
  const db = c.var.db;
  const current = monthOfDay(todayDhaka());
  const window = windowMonths(current);
  const built = (await buildFundSheets(db, await loadFundRows(db, entity), apiOrigin(c))).filter((b) => matchesPortfolioFilter({ tags: b.fund.tags, status: b.fund.effectiveStatus }, tag, status));
  const funds = built.map((b) => b.fund);
  const fundIds = funds.map((f) => f.id);
  const months = await buildMonths(db, c, window, current, fundIds);
  const pending = await db
    .select({ count: sql<number>`count(*)`, total: sql<number>`coalesce(sum(${schema.expenseRequests.amountPoisha}), 0)` })
    .from(schema.expenseRequests)
    .where(and(eq(schema.expenseRequests.status, "pending"), isNull(schema.expenseRequests.deletedAt), entity === "all" ? undefined : eq(schema.expenseRequests.entityId, entity)))
    .get();
  const txn = schema.transactions;
  const pendingRows =
    fundIds.length === 0
      ? { count: 0 }
      : await db
          .select({ count: sql<number>`count(*)` })
          .from(txn)
          .where(and(inArray(txn.fundId, fundIds), eq(txn.direction, "expense"), eq(txn.status, "pending"), isNull(txn.voidedAt)))
          .get();
  const byHead = new Map<string, { name: string; spentPoisha: number; allocatedPoisha: number }>();
  for (const head of funds.flatMap((f) => f.heads)) {
    const entry = byHead.get(head.name) ?? { name: head.name, spentPoisha: 0, allocatedPoisha: 0 };
    entry.spentPoisha += head.spentPoisha;
    entry.allocatedPoisha += head.allocatedPoisha ?? 0;
    byHead.set(head.name, entry);
  }
  const portfolioFunds = built.map(({ fund, summary }) => ({
    id: fund.id,
    name: fund.name,
    code: fund.code,
    tags: fund.tags,
    status: fund.effectiveStatus,
    awardPoisha: summary.awardPoisha,
    spentPoisha: summary.spentPoisha,
    pendingPoisha: summary.pendingPoisha,
    categories: summary.categories,
  }));
  const received = funds.reduce((n, f) => n + f.receivedPoisha, 0);
  const spent = funds.reduce((n, f) => n + f.spentPoisha, 0);
  const monthSpend = (month: string) => months.find((m) => m.month === month)?.expensePoisha ?? 0;
  const body: FinanceOverview = {
    entity,
    tag,
    status,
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
    closedThrough: closedThroughOf(months),
    keyFigures: portfolioKeyFigures(portfolioFunds, {
      expenses: Number(pendingRows?.count ?? 0),
      expensesPoisha: portfolioFunds.reduce((n, f) => n + f.pendingPoisha, 0),
      requests: Number(pending?.count ?? 0),
      requestsPoisha: Number(pending?.total ?? 0),
    }),
    portfolio: { rows: built.map(({ fund, summary }) => portfolioRow(fund, summary)), total: portfolioTotals(portfolioFunds) },
    categories: categoryBreakdown(portfolioFunds),
  };
  const filters = [entity, tag === "all" ? null : tag, status === "all" ? null : status].filter(Boolean).join(", ");
  await auditView(db, c, viewer, { type: "fund", id: "overview", label: "Finance overview" }, `Viewed the finance overview (${filters}).`);
  return c.json(body);
});

routes.get("/v1/funds", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const { entity } = parseQuery(c, entityQuery);
  const db = c.var.db;
  const funds = await buildFunds(db, await loadFundRows(db, entity), apiOrigin(c));
  await auditView(db, c, viewer, { type: "fund", id: "all", label: "All funds" }, "Viewed the list of funds.");
  return c.json(funds);
});

async function sheetFor(c: Parameters<typeof loadTransactions>[1], fundId: string): Promise<FundSheet> {
  const db = c.var.db;
  const row = await requireFundRow(db, fundId, notFound);
  const [built] = await buildFundSheets(db, [row], apiOrigin(c));
  if (!built) notFound("That fund");
  const transactions = await loadTransactions(db, c, eq(schema.transactions.fundId, fundId));
  return { fund: built.fund, summary: built.summary, transactions, closedMonths: await closedMonthKeys(db) };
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
