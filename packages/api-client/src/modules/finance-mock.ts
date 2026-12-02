import type { DashboardExpenseRequest, ExpenseRequest, FinanceTransaction, Fund } from "@big-brain/types";
import { headOfCategory, REQUEST_CATEGORIES } from "@big-brain/shared";
import { personRef } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, requireLevel, viewer } from "../mock/transport";
import { ApiError } from "../errors";
import { mockFundWriteApi } from "./finance-funds";
import type { FinanceApi } from "./finance";
import { STATUS_WORD, fundCsv, monthName, nextRequestStatus } from "./finance-rules";
import { CURRENT_MONTH, MOCK_TODAY, type RequestRow, latestAllowedDay, mockReceipt } from "./finance-mock-seeds";
import { db, store } from "./finance-mock-store";
import { EMPTY_ACCOUNT, MAX_REQUEST_POISHA, STATUS_RANK, SUPERADMIN_ONLY, accountFor, applyInput, closedMonths, decidableRow, emptyOverview, formOptionsFor, fundRow, matchesEntity, nextExpenseNo, numberMissing, overviewFor, publicRequest, refuseIfClosed, requestRow, salaryLines, salaryMonthsFor, toFund, toMonth, transactionRow, validateTransaction } from "./finance-mock-helpers";

export function mockFinanceApi(): FinanceApi {
  return {
    ...mockFundWriteApi({ store: db, toFund, numberMissing }),
    overview: (query = {}) => {
      return mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return overviewFor(query.entity);
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return emptyOverview(query.entity);
        },
      );
    },
    funds: (query = {}) =>
      mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return db().funds.filter((f) => matchesEntity(f.entityId, query.entity)).map(toFund);
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return [];
        },
      ),
    fund: (id) =>
      mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          const fund = toFund(fundRow(id));
          const transactions = db()
            .transactions.filter((t) => t.fundId === id)
            .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));
          return { fund, transactions, closedMonths: closedMonths() };
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          const fund = toFund(fundRow(id));
          return { fund: { ...fund, receivedPoisha: 0, spentPoisha: 0, balancePoisha: 0, heads: fund.heads.map((h) => ({ ...h, spentPoisha: 0, remainingPoisha: h.allocatedPoisha })) }, transactions: [], closedMonths: closedMonths() };
        },
      ),
    addTransaction: (fundId, input) =>
      mockWrite(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        fundRow(fundId);
        const head = validateTransaction(fundId, input);
        refuseIfClosed(input.occurredOn);
        const t: FinanceTransaction = {
          id: newId("txn"),
          fundId,
          direction: input.direction,
          occurredOn: input.occurredOn,
          budgetHeadId: null,
          budgetHeadName: null,
          description: "",
          counterparty: null,
          amountPoisha: 0,
          project: null,
          receipt: null,
          createdBy: personRef(viewer().id),
          createdAt: nowIso(),
          expenseRequestId: null,
          expenseNo: input.direction === "expense" ? nextExpenseNo(fundId) : null,
          receiptRef: null,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
        };
        applyInput(t, input, head);
        db().transactions.push(t);
        return t;
      }),
    updateTransaction: (id, input) =>
      mockWrite(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        const t = transactionRow(id);
        if (t.voidedAt) conflict("This transaction is voided and can no longer change.");
        refuseIfClosed(t.occurredOn);
        const head = validateTransaction(t.fundId, input);
        refuseIfClosed(input.occurredOn);
        applyInput(t, input, head);
        // Income turned into an expense gets a number; a number once given is kept.
        if (t.direction === "expense" && !t.expenseNo) t.expenseNo = nextExpenseNo(t.fundId);
        return t;
      }),
    voidTransaction: (id, reason) =>
      mockWrite(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        const t = transactionRow(id);
        if (t.voidedAt) conflict("This transaction is already voided.");
        if (!reason.trim()) invalid("Write why it is voided, for the history.", { reason: "required" });
        refuseIfClosed(t.occurredOn);
        t.voidedAt = nowIso();
        t.voidedBy = personRef(viewer().id);
        t.voidReason = reason.trim();
        return t;
      }),
    months: () =>
      mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          const ids = db().funds.map((f) => f.id);
          return db().months.map((m) => toMonth(m, ids));
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return emptyOverview().months;
        },
      ),
    closeMonth: (month) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can close a month.");
        const s = db();
        const row = s.months.find((m) => m.month === month) ?? notFound("That month");
        if (row.status === "closed") conflict(`${monthName(month)} is already closed.`);
        if (month >= CURRENT_MONTH) conflict(`${monthName(month)} has not ended yet. Close it after its last day.`);
        const earlier = s.months.filter((m) => m.month < month && m.status === "open").sort((a, b) => a.month.localeCompare(b.month))[0];
        if (earlier) conflict(`Close ${monthName(earlier.month)} first. Months close in order.`);
        row.status = "closed";
        row.closedAt = nowIso();
        row.closedBy = personRef(viewer().id);
        return toMonth(row, s.funds.map((f) => f.id));
      }),
    reopenMonth: (month, reason) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can reopen a month.");
        const s = db();
        const row = s.months.find((m) => m.month === month) ?? notFound("That month");
        if (row.status !== "closed") conflict(`${monthName(month)} is already open.`);
        if (!reason.trim()) invalid("Write why the month is reopened. It is kept in the audit log.", { reason: "required" });
        row.status = "open";
        row.reopenedAt = nowIso();
        row.reopenedBy = personRef(viewer().id);
        row.reopenReason = reason.trim();
        return toMonth(row, s.funds.map((f) => f.id));
      }),
    exportFund: (id) =>
      mockRead(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        const fund = toFund(fundRow(id));
        const transactions = db().transactions.filter((t) => t.fundId === id);
        const slug = fund.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        return { fileName: `${slug}-${MOCK_TODAY}.csv`, csv: fundCsv({ fund, transactions, closedMonths: closedMonths() }) };
      }),

    myRequests: () =>
      mockList(
        () => {
          const who = viewer();
          return db()
            .requests.filter((r) => r.requester.id === who.id && !r.withdrawnAt)
            .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
            .map(publicRequest);
        },
        () => [],
      ),
    allRequests: (query = {}) =>
      mockList(
        () => {
          requireLevel("superadmin", "Only Superadmins can see everyone's expense requests.");
          return db()
            .requests.filter(
              (r) =>
                !r.withdrawnAt &&
                (!query.status || r.status === query.status) &&
                matchesEntity(r.entityId, query.entity) &&
                (!query.projectId || r.project?.id === query.projectId),
            )
            .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || b.submittedAt.localeCompare(a.submittedAt))
            .map(publicRequest);
        },
        () => {
          requireLevel("superadmin", "Only Superadmins can see everyone's expense requests.");
          return [];
        },
      ),
    getRequest: (id) =>
      mockRead(() => {
        const row = requestRow(id);
        if (row.requester.id !== viewer().id && !hasLevel("superadmin")) notFound("That expense request");
        return publicRequest(row);
      }),
    requestFormOptions: () => mockRead(formOptionsFor),
    submitRequest: (input) =>
      mockWrite(() => {
        const who = viewer();
        const purpose = input.purpose.trim();
        if (purpose.length < 3) invalid("Say what the money was for, in a few words.", { purpose: "required" });
        if (!Number.isSafeInteger(input.amountPoisha) || input.amountPoisha <= 0) invalid("Enter an amount above zero.", { amountPoisha: "positive" });
        if (input.amountPoisha > MAX_REQUEST_POISHA) invalid("Requests above ৳5,00,000 go through a fund expense, not a request.", { amountPoisha: "max" });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) invalid("Pick the day you spent the money.", { expenseDate: "required" });
        if (input.expenseDate > latestAllowedDay()) invalid("The date cannot be in the future.", { expenseDate: "future" });
        if (!input.receipt?.name) invalid("Attach the receipt.", { receipt: "required" });
        if (!(REQUEST_CATEGORIES as readonly string[]).includes(input.category)) invalid("Pick what the money is for: Data collection, Transportation, Equipment or Others.", { category: "required" });
        const other = input.projectOther?.trim() ?? "";
        if (input.projectId && other) invalid("Pick a project or Other, not both.", { projectOther: "custom" });
        if (!input.projectId && other.length < 2) invalid("Pick a project, or choose Other and say what the money is for.", { projectOther: "custom" });
        if (other.length > 120) invalid("Keep it under 120 characters.", { projectOther: "max" });
        const options = formOptionsFor();
        const project = input.projectId ? options.projects.find((p) => p.id === input.projectId) : undefined;
        if (input.projectId && !project) invalid("Pick one of your projects.", { projectId: "not_member" });
        const s = db();
        const num = s.nextReference++;
        const row: RequestRow = {
          id: `exp_${num}`,
          reference: `EXP-${String(num).padStart(4, "0")}`,
          purpose,
          amountPoisha: input.amountPoisha,
          expenseDate: input.expenseDate,
          submittedAt: nowIso(),
          requester: personRef(who.id),
          entityId: project?.entityId ?? who.entityIds[0] ?? "solutions",
          project: project ? { id: project.id, name: project.name } : null,
          projectOther: project ? null : other,
          category: input.category,
          suggestedHead: input.suggestedHead ?? headOfCategory(input.category),
          receipt: mockReceipt(input.receipt) ?? input.receipt,
          status: "pending",
          decidedBy: null,
          decidedAt: null,
          rejectionReason: null,
          paidAt: null,
          paidFrom: null,
          transactionId: null,
          withdrawnAt: null,
        };
        s.requests.push(row);
        return publicRequest(row);
      }),
    approveRequest: (id) =>
      mockWrite(() => {
        const row = decidableRow(id, "approve");
        if (row.requester.id === viewer().id) throw new ApiError("forbidden", "You cannot approve your own request. Another Superadmin must.", 403);
        row.status = "approved";
        row.decidedBy = personRef(viewer().id);
        row.decidedAt = nowIso();
        return publicRequest(row);
      }),
    rejectRequest: (id, reason) =>
      mockWrite(() => {
        const row = decidableRow(id, "reject");
        if (!reason.trim()) invalid("Write a reason so the requester knows what to fix.", { reason: "required" });
        row.status = "rejected";
        row.decidedBy = personRef(viewer().id);
        row.decidedAt = nowIso();
        row.rejectionReason = reason.trim();
        return publicRequest(row);
      }),
    markPaid: (id, input) =>
      mockWrite(() => {
        const row = decidableRow(id, "markPaid");
        const payNow = row.status === "pending";
        if (payNow && row.requester.id === viewer().id) throw new ApiError("forbidden", "You cannot pay your own request. Another Superadmin must approve it.", 403);
        const s = db();
        const fund = s.funds.find((f) => f.id === input.fundId);
        if (!fund) invalid("Pick the fund it was paid from.", { fundId: "required" });
        const head = s.heads.find((h) => h.id === input.budgetHeadId && h.fundId === fund.id);
        if (!head) invalid("Pick a budget head in that fund.", { budgetHeadId: "required" });
        refuseIfClosed(MOCK_TODAY);
        const txn: FinanceTransaction = {
          id: newId("txn"),
          fundId: fund.id,
          direction: "expense",
          occurredOn: MOCK_TODAY,
          budgetHeadId: head.id,
          budgetHeadName: head.name,
          description: `${row.reference} ${row.purpose}`,
          counterparty: row.requester.name,
          amountPoisha: row.amountPoisha,
          project: row.project,
          receipt: row.receipt,
          createdBy: personRef(viewer().id),
          createdAt: nowIso(),
          expenseRequestId: row.id,
          expenseNo: nextExpenseNo(fund.id),
          receiptRef: row.reference,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
        };
        s.transactions.push(txn);
        if (payNow) {
          row.decidedBy = personRef(viewer().id);
          row.decidedAt = txn.createdAt;
        }
        row.status = "paid";
        row.paidAt = txn.createdAt;
        row.paidFrom = { fundId: fund.id, fundName: fund.name, budgetHeadId: head.id, budgetHeadName: head.name };
        row.transactionId = txn.id;
        return publicRequest(row);
      }),
    withdrawRequest: (id) =>
      mockWrite(() => {
        const row = requestRow(id);
        if (row.requester.id !== viewer().id) notFound("That expense request");
        if (!nextRequestStatus(row.status, "withdraw")) conflict(`${row.reference} is already ${STATUS_WORD[row.status]} and can no longer be withdrawn.`);
        row.withdrawnAt = nowIso();
      }),
    restoreRequest: (id) =>
      mockWrite(() => {
        const row = db().requests.find((r) => r.id === id);
        if (!row || row.requester.id !== viewer().id) notFound("That expense request");
        row.withdrawnAt = null;
        return publicRequest(row);
      }),

    myAccount: () =>
      mockList(
        () => {
          const who = viewer();
          return accountFor((r) => r.requester.id === who.id);
        },
        () => EMPTY_ACCOUNT,
      ),
    allAccounts: (query = {}) =>
      mockList(
        () => {
          requireLevel("superadmin", "Only Superadmins can see everyone's expense accounts.");
          return accountFor(
            (r) =>
              matchesEntity(r.entityId, query.entity) &&
              (!query.projectId || (query.projectId === "other" ? r.project === null : r.project?.id === query.projectId)),
          );
        },
        () => {
          requireLevel("superadmin", "Only Superadmins can see everyone's expense accounts.");
          return EMPTY_ACCOUNT;
        },
      ),

    mySalary: () => mockList(() => salaryMonthsFor(viewer().id), () => []),
    payslip: (id) =>
      mockRead(() => {
        const who = viewer();
        const month = salaryMonthsFor(who.id).find((m) => m.id === id);
        if (!month) notFound("That payslip");
        const entityId = who.entityIds[0] ?? "solutions";
        const serial = 400 + Number(month.month.slice(5)) * 3 + who.id.length;
        return {
          ...month,
          person: personRef(who.id),
          title: who.title ?? who.role.name,
          entityId,
          lines: salaryLines(month.grossPoisha),
          paymentNote: month.status === "paid" ? `Bank transfer to the account ending ${String(1000 + who.id.length * 371).slice(-4)}` : null,
          documentReference: month.status === "paid" ? `${entityId === "lab" ? "LAB" : "SOL"}-${month.month.slice(0, 4)}-PS-${String(serial).padStart(4, "0")}` : null,
        };
      }),
  };
}

/** The project hub mock's read of finance: funds that pay for a project, with totals. No permission check. */
export function mockFundsOfProject(projectId: string): Fund[] {
  return db().funds.filter((f) => f.projectId === projectId).map(toFund);
}

/** The project hub mock's read of finance: a project's expense requests, withdrawn ones left out. No permission check. */
export function mockRequestsOfProject(projectId: string): ExpenseRequest[] {
  return db().requests.filter((r) => !r.withdrawnAt && r.project?.id === projectId).map(publicRequest);
}

/** Home's approvals inbox mock: pending requests, withdrawn ones left out, oldest first, in the dashboard shape. No permission check. */
export function mockPendingExpenseRequests(): DashboardExpenseRequest[] {
  return db()
    .requests.filter((r) => !r.withdrawnAt && r.status === "pending")
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt) || a.id.localeCompare(b.id))
    .map((r) => ({
      id: r.id,
      reference: r.reference,
      purpose: r.purpose,
      amountPoisha: r.amountPoisha,
      requester: r.requester,
      submittedAt: r.submittedAt,
      ...(r.project ? { project: r.project } : {}),
      entityId: r.entityId,
    }));
}
