import { schema, type Db } from "@big-brain/db";
import type { EntityId, Fund, FundSheetSummary, FundTag } from "@big-brain/types";
import { effectiveFundStatus, summariseSheet, type ExpenseSum } from "@big-brain/shared";
import { and, asc, inArray, isNull, sql } from "drizzle-orm";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { loadProjects, projectRef, type FundRow } from "./queries";
import { todayDhaka } from "./rules";

/*
 * Funds with their header (tags, PI, RAs, project), categories and totals.
 * Totals count approved, not voided rows only; planned and pending expenses wait.
 */

const { transactions: txn, budgetHeads, fundTags, fundPeople } = schema;

interface Sum {
  fundId: string;
  headId: string | null;
  direction: "income" | "expense";
  status: "planned" | "pending" | "approved" | "void";
  total: number;
}

/** Sums of not voided transactions by fund, head, direction and status: one query for every fund. */
async function sums(db: Db, fundIds: readonly string[]): Promise<Sum[]> {
  const rows = await db
    .select({ fundId: txn.fundId, headId: txn.budgetHeadId, direction: txn.direction, status: txn.status, total: sql<number>`coalesce(sum(${txn.amountPoisha}), 0)` })
    .from(txn)
    .where(and(isNull(txn.voidedAt), inArray(txn.fundId, [...fundIds])))
    .groupBy(txn.fundId, txn.budgetHeadId, txn.direction, txn.status)
    .all();
  return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

export interface BuiltFund {
  fund: Fund;
  summary: FundSheetSummary;
}

/**
 * Funds with header, heads, totals and the sheet summary. Heads, sums, tags and RAs are one query
 * each; people and projects one more each when a fund names any. `origin` builds avatar URLs.
 */
export async function buildFundSheets(db: Db, rows: readonly FundRow[], origin = ""): Promise<BuiltFund[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [heads, all, tags, people] = await Promise.all([
    db.select().from(budgetHeads).where(inArray(budgetHeads.fundId, ids)).orderBy(asc(budgetHeads.position), asc(budgetHeads.id)).all(),
    sums(db, ids),
    db.select().from(fundTags).where(inArray(fundTags.fundId, ids)).all(),
    db.select().from(fundPeople).where(inArray(fundPeople.fundId, ids)).orderBy(asc(fundPeople.position)).all(),
  ]);
  const personIds = [...rows.flatMap((r) => (r.piUserId ? [r.piUserId] : [])), ...people.map((p) => p.userId)];
  const refs = await loadPersonRefs(db, origin, personIds);
  const projects = rows.some((r) => r.projectId) ? await loadProjects(db) : new Map();
  const today = todayDhaka();
  return rows.map((f) => {
    const own = all.filter((s) => s.fundId === f.id);
    const approved = (direction: "income" | "expense") => own.filter((s) => s.direction === direction && s.status === "approved").reduce((n, s) => n + s.total, 0);
    const receivedPoisha = approved("income");
    const spentPoisha = approved("expense");
    const ownHeads = heads.filter((h) => h.fundId === f.id);
    const expenseSums: ExpenseSum[] = own.filter((s) => s.direction === "expense").map((s) => ({ headId: s.headId, status: s.status, total: s.total }));
    const summary = summariseSheet(
      f.totalPoisha,
      ownHeads.map((h) => ({ id: h.id, name: h.name, allocatedPoisha: h.allocatedPoisha, removed: h.deletedAt !== null })),
      expenseSums,
    );
    const fund: Fund = {
      id: f.id,
      name: f.name,
      type: f.type,
      source: f.source,
      entityId: f.entityScope as EntityId,
      totalPoisha: f.totalPoisha,
      startsOn: f.startsOn,
      endsOn: f.endsOn,
      receivedPoisha,
      spentPoisha,
      balancePoisha: receivedPoisha - spentPoisha,
      heads: ownHeads
        .filter((h) => h.deletedAt === null)
        .map((h) => {
          const spent = summary.categories.find((c) => c.id === h.id)?.spentPoisha ?? 0;
          return { id: h.id, fundId: h.fundId, name: h.name, allocatedPoisha: h.allocatedPoisha, spentPoisha: spent, remainingPoisha: h.allocatedPoisha === null ? null : h.allocatedPoisha - spent };
        }),
      code: f.code,
      tags: tags.filter((t) => t.fundId === f.id).map((t) => t.tag as FundTag).sort(),
      status: f.status,
      effectiveStatus: effectiveFundStatus(f.status, f.startsOn, today),
      pi: f.piUserId ? refOrPlaceholder(refs, f.piUserId) : null,
      piName: f.piName,
      ras: people.filter((p) => p.fundId === f.id && p.role === "ra").map((p) => refOrPlaceholder(refs, p.userId)),
      awardId: f.awardId,
      project: projectRef(projects, f.projectId),
    };
    return { fund, summary };
  });
}

/** Funds with header, heads and totals. */
export async function buildFunds(db: Db, rows: readonly FundRow[], origin = ""): Promise<Fund[]> {
  return (await buildFundSheets(db, rows, origin)).map((b) => b.fund);
}
