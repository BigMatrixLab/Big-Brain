import { schema } from "@big-brain/db";
import { createStore, RAISE_FROM, SALARY, salaryMonthsFor, stamp } from "@big-brain/api-client/modules/finance";
import { shiftMonth, salaryLines } from "./rules";
import { seedRows, type ModuleSeed } from "../../seed/types";

/*
 * Demo data for the finance module, built from the api-client mock's own generator
 * (createStore in packages/api-client/src/modules/finance.ts) so ids, amounts and
 * statuses match what the web app shows on the mock: five funds (the HealthTech grant from the
 * owner's sheet among them), their categories, tags and RAs,
 * about 100 transactions (one voided), February to September closed, EXP-0168 to EXP-0205 requests
 * and a salary per person with payments for every earlier month.
 */

const ms = (iso: string): number => Date.parse(iso);

export const seed: ModuleSeed = async () => {
  const store = createStore();

  const files: (typeof schema.files.$inferInsert)[] = [];
  const addFile = (id: string, ownerModule: "expense" | "fund", uploadedBy: string, at: string, f: { name: string; sizeBytes: number; contentType: string }) => {
    files.push({ id, r2Key: `${ownerModule}/${id}`, filename: f.name, contentType: f.contentType, sizeBytes: f.sizeBytes, ownerModule, uploadedBy, createdAt: ms(at), confirmedAt: null });
  };

  // Request receipts first: the expense transaction a paid request created reuses the same file.
  const requestFile = new Map<string, string>();
  for (const r of store.requests) {
    const id = `fil_${r.id}`;
    requestFile.set(r.id, id);
    addFile(id, "expense", r.requester.id, r.submittedAt, r.receipt);
  }
  const txnFile = (t: (typeof store.transactions)[number]): string | null => {
    if (t.expenseRequestId) return requestFile.get(t.expenseRequestId) ?? null;
    if (!t.receipt) return null;
    const id = `fil_${t.id}`;
    addFile(id, "fund", t.createdBy.id, t.createdAt, t.receipt);
    return id;
  };

  const transactions = store.transactions.map((t) => ({
    id: t.id,
    fundId: t.fundId,
    budgetHeadId: t.budgetHeadId,
    direction: t.direction,
    amountPoisha: t.amountPoisha,
    occurredOn: t.occurredOn,
    description: t.description,
    counterparty: t.counterparty,
    receiptFileId: txnFile(t),
    projectId: t.project?.id ?? null,
    expenseRequestId: t.expenseRequestId,
    salaryPaymentId: null,
    expenseNo: t.expenseNo,
    payeeUserId: t.payee?.id ?? null,
    receiptRef: t.receiptRef,
    status: t.status,
    enteredBy: t.createdBy.id,
    createdAt: ms(t.createdAt),
    updatedAt: ms(t.voidedAt ?? t.createdAt),
    updatedBy: t.voidedBy?.id ?? null,
    voidedAt: t.voidedAt ? ms(t.voidedAt) : null,
    voidedBy: t.voidedBy?.id ?? null,
    voidReason: t.voidReason,
  }));

  const transactionHistory: (typeof schema.transactionHistory.$inferInsert)[] = [];
  for (const t of store.transactions) {
    transactionHistory.push({
      id: `txh_seed_${t.id}`,
      transactionId: t.id,
      action: "created",
      oldValue: null,
      newValue: { direction: t.direction, occurredOn: t.occurredOn, budgetHeadId: t.budgetHeadId, description: t.description, amountPoisha: t.amountPoisha },
      changedBy: t.createdBy.id,
      changedAt: ms(t.createdAt),
    });
    if (t.voidedAt && t.voidedBy) {
      transactionHistory.push({ id: `txh_seed_void_${t.id}`, transactionId: t.id, action: "voided", oldValue: null, newValue: { voidReason: t.voidReason }, changedBy: t.voidedBy.id, changedAt: ms(t.voidedAt) });
    }
  }

  const requests = store.requests.map((r) => ({
    id: r.id,
    reference: r.reference,
    requesterId: r.requester.id,
    entityId: r.entityId,
    amountPoisha: r.amountPoisha,
    purpose: r.purpose,
    spentOn: r.expenseDate,
    projectId: r.project?.id ?? null,
    suggestedHead: r.suggestedHead,
    receiptFileId: requestFile.get(r.id) ?? null,
    status: r.status,
    decidedBy: r.decidedBy?.id ?? null,
    decidedAt: r.decidedAt ? ms(r.decidedAt) : null,
    rejectionReason: r.rejectionReason,
    fundId: r.paidFrom?.fundId ?? null,
    budgetHeadId: r.paidFrom?.budgetHeadId ?? null,
    transactionId: r.transactionId,
    paidBy: r.paidAt ? (r.decidedBy?.id ?? null) : null,
    paidAt: r.paidAt ? ms(r.paidAt) : null,
    submittedAt: ms(r.submittedAt),
    deletedAt: null,
    deletedBy: null,
  }));

  const requestHistory: (typeof schema.expenseRequestHistory.$inferInsert)[] = [];
  for (const r of store.requests) {
    requestHistory.push({ id: `erh_seed_${r.id}_1`, expenseRequestId: r.id, action: "submitted", actorId: r.requester.id, comment: null, at: ms(r.submittedAt) });
    if (r.decidedBy && r.decidedAt) {
      const action = r.status === "rejected" ? "rejected" : "approved";
      requestHistory.push({ id: `erh_seed_${r.id}_2`, expenseRequestId: r.id, action, actorId: r.decidedBy.id, comment: r.rejectionReason, at: ms(r.decidedAt) });
    }
    if (r.paidAt && r.decidedBy) {
      requestHistory.push({ id: `erh_seed_${r.id}_3`, expenseRequestId: r.id, action: "paid", actorId: r.decidedBy.id, comment: r.paidFrom ? `${r.paidFrom.fundName}, ${r.paidFrom.budgetHeadName}` : null, at: ms(r.paidAt) });
    }
  }

  // Months: a row exists only for months that were ever closed. June to September are closed;
  // August was reopened once and closed again.
  const closedMonths = [
    // Before the overview's six months: closed on the 5th of the next month, never reopened.
    ...store.closedBefore.map((month) => ({ month, status: "closed" as const, closedAt: stamp(`${shiftMonth(month, 1)}-05`, 18), closedBy: { id: "usr_tanvir" }, reopenedAt: null, reopenedBy: null, reopenReason: null })),
    ...store.months.filter((m) => m.status === "closed"),
  ];
  const monthHistory: (typeof schema.financeMonthHistory.$inferInsert)[] = [];
  for (const m of closedMonths) {
    const next = shiftMonth(m.month, 1);
    if (m.reopenedAt && m.reopenedBy) {
      monthHistory.push({ id: `fmh_seed_${m.month}_1`, month: m.month, action: "closed", reason: null, actedBy: m.closedBy?.id ?? m.reopenedBy.id, actedAt: ms(stamp(`${next}-01`, 18)) });
      monthHistory.push({ id: `fmh_seed_${m.month}_2`, month: m.month, action: "reopened", reason: m.reopenReason, actedBy: m.reopenedBy.id, actedAt: ms(m.reopenedAt) });
    }
    if (m.closedAt && m.closedBy) {
      monthHistory.push({ id: `fmh_seed_${m.month}_3`, month: m.month, action: "closed", reason: null, actedBy: m.closedBy.id, actedAt: ms(m.closedAt) });
    }
  }

  // Salaries: the mock's fixed amounts, with the raise from July 2026, and a payment for every month before the current one.
  const salaries: (typeof schema.salaries.$inferInsert)[] = [];
  const salaryPayments: (typeof schema.salaryPayments.$inferInsert)[] = [];
  for (const [userId, plan] of Object.entries(SALARY)) {
    const months = salaryMonthsFor(userId);
    if (months.length === 0) continue;
    const oldest = months[months.length - 1]?.month ?? RAISE_FROM;
    if (plan.from !== plan.before && oldest < RAISE_FROM) {
      salaries.push({ id: `slr_${userId.slice(4)}_1`, userId, monthlyPoisha: plan.before * 100, effectiveFrom: `${oldest}-01` });
      salaries.push({ id: `slr_${userId.slice(4)}_2`, userId, monthlyPoisha: plan.from * 100, effectiveFrom: `${RAISE_FROM}-01` });
    } else {
      salaries.push({ id: `slr_${userId.slice(4)}_1`, userId, monthlyPoisha: (oldest < RAISE_FROM ? plan.before : plan.from) * 100, effectiveFrom: `${oldest}-01` });
    }
    for (const m of months) {
      if (m.status !== "paid" || !m.paidOn) continue;
      salaryPayments.push({
        id: m.id,
        userId,
        month: m.month,
        grossPoisha: m.grossPoisha,
        deductionsPoisha: m.deductionsPoisha,
        amountPoisha: m.netPoisha,
        lines: salaryLines(m.grossPoisha),
        fundId: null,
        budgetHeadId: null,
        paidOn: m.paidOn,
        method: "bank_transfer",
        paymentNote: `Bank transfer to the account ending ${String(1000 + userId.length * 371).slice(-4)}`,
        paidBy: "usr_tanvir",
        paidAt: ms(stamp(m.paidOn, 12)),
        transactionId: null,
        payslipDocumentId: null,
      });
    }
  }

  const stamps = { createdAt: ms("2026-01-05T04:00:00Z"), updatedAt: ms("2026-01-05T04:00:00Z"), createdBy: "usr_tanvir" };
  return [
    seedRows(
      schema.funds,
      store.funds.map((f) => ({
        id: f.id,
        name: f.name,
        type: f.type,
        source: f.source,
        entityScope: f.entityId,
        totalPoisha: f.totalPoisha,
        startsOn: f.startsOn,
        endsOn: f.endsOn,
        status: f.status,
        code: f.code,
        piUserId: f.piUserId,
        piName: f.piName,
        awardId: f.awardId,
        projectId: f.projectId,
        ...stamps,
        // Added after the first four, so it lists last as on the mock.
        ...(f.id === "fund_lab_healthtech" ? { createdAt: ms("2026-01-20T04:00:00Z"), updatedAt: ms("2026-01-20T04:00:00Z") } : {}),
      })),
    ),
    seedRows(schema.fundTags, store.funds.flatMap((f) => f.tags.map((tag) => ({ fundId: f.id, tag })))),
    seedRows(schema.fundPeople, store.funds.flatMap((f) => f.raIds.map((userId, position) => ({ fundId: f.id, userId, role: "ra" as const, position })))),
    seedRows(schema.budgetHeads, store.heads.map((h) => ({ id: h.id, fundId: h.fundId, name: h.name, allocatedPoisha: h.allocatedPoisha, position: h.position, deletedAt: null, deletedBy: null }))),
    seedRows(schema.files, files),
    seedRows(schema.transactions, transactions),
    seedRows(schema.transactionHistory, transactionHistory),
    seedRows(
      schema.financeMonths,
      closedMonths.map((m) => ({
        month: m.month,
        status: "closed" as const,
        closedAt: m.closedAt ? ms(m.closedAt) : null,
        closedBy: m.closedBy?.id ?? null,
        reopenedAt: m.reopenedAt ? ms(m.reopenedAt) : null,
        reopenedBy: m.reopenedBy?.id ?? null,
        reopenReason: m.reopenReason,
      })),
    ),
    seedRows(schema.financeMonthHistory, monthHistory),
    seedRows(schema.expenseRequests, requests),
    seedRows(schema.expenseRequestHistory, requestHistory),
    seedRows(schema.salaries, salaries),
    seedRows(schema.salaryPayments, salaryPayments),
  ];
};
