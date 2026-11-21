import { schema } from "@big-brain/db";
import type { DocumentRecord, Payroll, PayrollBulkResult, Payslip, PersonSalary } from "@big-brain/types";
import { and, eq, isNotNull } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { clock } from "../src/modules/finance/rules";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Finance v2 payroll (docs/01-product/finance-v2-plan.md, section 4): salaries on profiles, the
// payroll table, Mark paid with a fund expense, payslips through the document flow, bulk actions
// and closed months. Clock: Wed 18 Nov 2026. Integer poisha throughout.

const TANVIR = "usr_tanvir"; // Superadmin
const FARHAN = "usr_farhan"; // Admin
const MISBAH = "usr_misbah"; // Member, Solutions
const NADIA = "usr_nadia"; // Member, Lab, an RA on the HealthTech grant
const AYESHA = "usr_ayesha"; // Member, Lab, an RA on the HealthTech grant
const HT = "fund_lab_healthtech";
const NOV = "2026-11";
const CLOSED = "2026-09";

const pay = (fundId?: string) => ({ month: NOV, paidOn: "2026-11-18", method: "bank_transfer", note: "November run", ...(fundId ? { fundId } : {}) });

async function status(method: string, path: string, as?: string, body?: unknown): Promise<number> {
  return (await call(method, path, { ...(as ? { as } : {}), body })).status;
}

async function payment(userId: string, month = NOV) {
  return db().select().from(schema.salaryPayments).where(and(eq(schema.salaryPayments.userId, userId), eq(schema.salaryPayments.month, month))).get();
}

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
  await seedModule(documentsSeed);
});

describe("permissions", () => {
  const endpoints: [string, string, unknown?][] = [
    ["GET", `/api/v1/finance/payroll?month=${NOV}`],
    ["POST", `/api/v1/finance/payroll/${MISBAH}/pay`, pay()],
    ["POST", "/api/v1/finance/payroll/pay", { ...pay(), items: [{ userId: MISBAH }] }],
    ["POST", `/api/v1/finance/payroll/${MISBAH}/payslip`, { month: NOV }],
    ["POST", "/api/v1/finance/payroll/payslips", { month: NOV, userIds: [MISBAH] }],
    ["PUT", `/api/v1/people/${MISBAH}/salary`, { monthlyPoisha: 90_000_00, effectiveFrom: "2026-12" }],
  ];

  it("refuses Members and Admins with 403 and anyone signed out with 401", async () => {
    for (const [method, path, body] of endpoints) {
      expect(await status(method, path, MISBAH, body)).toBe(403);
      expect(await status(method, path, FARHAN, body)).toBe(403);
      expect(await status(method, path, undefined, body)).toBe(401);
    }
    expect(await payment(MISBAH)).toBeUndefined();
  });

  it("lets a Superadmin read payroll; people read only their own salary", async () => {
    expect(await status("GET", `/api/v1/finance/payroll?month=${NOV}`, TANVIR)).toBe(200);
    expect(await status("GET", `/api/v1/people/${MISBAH}/salary`, MISBAH)).toBe(200);
    expect(await status("GET", `/api/v1/people/${NADIA}/salary`, MISBAH)).toBe(403);
    expect(await status("GET", `/api/v1/people/${NADIA}/salary`, FARHAN)).toBe(403);
    expect(await status("GET", `/api/v1/people/${NADIA}/salary`)).toBe(401);
    expect(await status("GET", `/api/v1/people/${NADIA}/salary`, TANVIR)).toBe(200);
    expect(await status("GET", "/api/v1/finance/payroll?month=2026-13", TANVIR)).toBe(400);
  });
});

describe("payroll table", () => {
  it("lists active people with salaries, suggests the RA's grant and totals in integer poisha", async () => {
    const payroll = await json<Payroll>("GET", `/api/v1/finance/payroll?month=${NOV}`, { as: TANVIR });
    expect(payroll).toMatchObject({ month: NOV, locked: false, lockReason: null });
    const nadia = payroll.rows.find((r) => r.person.id === NADIA);
    expect(nadia).toMatchObject({ status: "not_paid", entityId: "lab", email: expect.stringContaining("@"), suggestedFundId: HT, payment: null, payslip: null });
    expect(payroll.rows.some((r) => r.person.id === "usr_jamal")).toBe(false); // deactivated
    expect(payroll.rows.some((r) => r.person.id === "usr_ruma")).toBe(false); // invited
    const ht = payroll.funds.find((f) => f.fundId === HT);
    expect(ht).toMatchObject({ budgetHeadName: "RA salary", raIds: [NADIA, AYESHA] });
    expect(payroll.funds.find((f) => f.fundId === "fund_sol_operating")?.budgetHeadName).toBe("Salary");
    const salaried = payroll.rows.filter((r) => r.monthlyPoisha !== null);
    const sum = salaried.reduce((n, r) => n + (r.monthlyPoisha ?? 0), 0);
    expect(payroll.totals).toEqual({ people: salaried.length, paidCount: 0, payrollPoisha: sum, paidPoisha: 0, unpaidPoisha: sum });
    expect(Number.isSafeInteger(sum)).toBe(true);
  });

  it("shows earlier months as paid and a closed month as locked with the reopen path", async () => {
    const sept = await json<Payroll>("GET", `/api/v1/finance/payroll?month=${CLOSED}`, { as: TANVIR });
    expect(sept.locked).toBe(true);
    expect(sept.lockReason).toContain("reopen");
    expect(sept.rows.find((r) => r.person.id === MISBAH)?.payment?.method).toBe("bank_transfer");
    expect(sept.totals.unpaidPoisha).toBe(0);
    expect(sept.totals.paidPoisha).toBe(sept.totals.payrollPoisha);
  });
});

describe("mark paid", () => {
  it("records the payment and an approved RA salary expense in the grant, numbered per fund", async () => {
    const salary = (await json<Payroll>("GET", `/api/v1/finance/payroll?month=${NOV}`, { as: TANVIR })).rows.find((r) => r.person.id === NADIA)!.monthlyPoisha!;
    const after = await json<Payroll>("POST", `/api/v1/finance/payroll/${NADIA}/pay`, { as: TANVIR, body: pay(HT) });
    const row = after.rows.find((r) => r.person.id === NADIA)!;
    expect(row.status).toBe("paid");
    expect(row.payment).toMatchObject({ paidOn: "2026-11-18", method: "bank_transfer", note: "November run", netPoisha: salary, fund: { id: HT, code: "HT" }, budgetHeadName: "RA salary", expenseNo: "EXP-HT-013" });
    const p = await payment(NADIA);
    const txn = await db().select().from(schema.transactions).where(eq(schema.transactions.id, p!.transactionId!)).get();
    expect(txn).toMatchObject({ fundId: HT, direction: "expense", status: "approved", amountPoisha: salary, payeeUserId: NADIA, counterparty: "Nadia Karim", expenseNo: "EXP-HT-013", salaryPaymentId: p!.id, occurredOn: "2026-11-18" });
    expect(txn?.budgetHeadId).toBe("head_healthtech_ra_salary");
    expect(p).toMatchObject({ fundId: HT, method: "bank_transfer", paidBy: TANVIR });
    const history = await db().select().from(schema.transactionHistory).where(eq(schema.transactionHistory.transactionId, txn!.id)).all();
    expect(history.map((h) => h.action)).toEqual(["created"]);
    const audit = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "finance.salary_paid"), eq(schema.auditLog.targetId, NADIA))).all();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.details).not.toMatch(/\d{2},\d{3}/); // no amounts in the log
    expect(after.totals.paidPoisha).toBe(salary);
  });

  it("files a company fund salary under Salary and refuses paying twice, future dates and no-salary funds", async () => {
    const after = await json<Payroll>("POST", `/api/v1/finance/payroll/${MISBAH}/pay`, { as: TANVIR, body: pay("fund_sol_operating") });
    expect(after.rows.find((r) => r.person.id === MISBAH)?.payment).toMatchObject({ budgetHeadName: "Salary", expenseNo: expect.stringMatching(/^EXP-SOLOPS-\d{3}$/) });
    expect(await status("POST", `/api/v1/finance/payroll/${MISBAH}/pay`, TANVIR, pay())).toBe(409);
    expect(await status("POST", `/api/v1/finance/payroll/${AYESHA}/pay`, TANVIR, { ...pay(), paidOn: "2026-11-25" })).toBe(400);
    expect(await status("POST", `/api/v1/finance/payroll/${AYESHA}/pay`, TANVIR, pay("fund_lab_seed"))).toBe(400);
    expect(await status("POST", "/api/v1/finance/payroll/usr_nobody/pay", TANVIR, pay())).toBe(404);
  });

  it("pays without a fund and records no expense", async () => {
    await json<Payroll>("POST", `/api/v1/finance/payroll/usr_imran/pay`, { as: TANVIR, body: pay() });
    expect(await payment("usr_imran")).toMatchObject({ fundId: null, transactionId: null });
  });
});

describe("payslips", () => {
  it("refuses a payslip before the month is paid", async () => {
    expect(await status("POST", `/api/v1/finance/payroll/${AYESHA}/payslip`, TANVIR, { month: NOV })).toBe(409);
  });

  it("issues the payslip on the person's letterhead and links it from the payment", async () => {
    const after = await json<Payroll>("POST", `/api/v1/finance/payroll/${NADIA}/payslip`, { as: TANVIR, body: { month: NOV } });
    const row = after.rows.find((r) => r.person.id === NADIA)!;
    expect(row.payslip?.reference).toMatch(/^BML\/FIN\/2026\/\d{4}$/);
    const p = await payment(NADIA);
    expect(p?.payslipDocumentId).toBe(row.payslip?.documentId);
    const doc = await json<DocumentRecord>("GET", `/api/v1/documents/${row.payslip!.documentId}`, { as: NADIA });
    expect(doc).toMatchObject({ typeId: "payslip", entityId: "lab", status: "issued", referenceNumber: row.payslip?.reference });
    const f = doc.fields as Record<string, number | string>;
    expect(Number(f.basic) + Number(f.houseRent) + Number(f.medical)).toBe(p!.grossPoisha);
    expect(f.payMonth).toBe(NOV);
    // The employee sees it under My salary, with the document to open.
    const slip = await json<Payslip>("GET", `/api/v1/me/salary/${p!.id}`, { as: NADIA });
    expect(slip).toMatchObject({ status: "paid", documentId: row.payslip?.documentId, documentReference: row.payslip?.reference, method: "bank_transfer" });
    expect(await status("POST", `/api/v1/finance/payroll/${NADIA}/payslip`, TANVIR, { month: NOV })).toBe(409);
  });
});

describe("bulk", () => {
  it("pays several people in one batch, numbering expenses in order and skipping who is already paid", async () => {
    const result = await json<PayrollBulkResult>("POST", "/api/v1/finance/payroll/pay", {
      as: TANVIR,
      body: { ...pay(), items: [{ userId: AYESHA, fundId: HT }, { userId: "usr_tahmina", fundId: HT }, { userId: NADIA, fundId: HT }] },
    });
    expect(result.done).toEqual([AYESHA, "usr_tahmina"]);
    expect(result.skipped).toEqual([{ userId: NADIA, reason: "Nadia Karim is already paid." }]);
    const nums = await db().select({ no: schema.transactions.expenseNo, payee: schema.transactions.payeeUserId }).from(schema.transactions).where(and(eq(schema.transactions.fundId, HT), isNotNull(schema.transactions.salaryPaymentId))).all();
    expect(nums.map((n) => n.no).sort()).toEqual(["EXP-HT-013", "EXP-HT-014", "EXP-HT-015"]);
  });

  it("generates payslips in chunks of three and refuses larger chunks", async () => {
    expect(await status("POST", "/api/v1/finance/payroll/payslips", TANVIR, { month: NOV, userIds: [AYESHA, MISBAH, "usr_tahmina", "usr_imran"] })).toBe(400);
    const result = await json<PayrollBulkResult>("POST", "/api/v1/finance/payroll/payslips", { as: TANVIR, body: { month: NOV, userIds: [AYESHA, MISBAH, "usr_rafi"] } });
    expect(result.done).toEqual([AYESHA, MISBAH]);
    expect(result.skipped[0]?.userId).toBe("usr_rafi");
    expect((await payment(MISBAH))?.payslipDocumentId).toBeTruthy();
    const misbahDoc = await db().select().from(schema.documents).where(eq(schema.documents.id, (await payment(MISBAH))!.payslipDocumentId!)).get();
    expect(misbahDoc?.referenceNo).toMatch(/^BMS\/FIN\//);
  });
});

describe("closed months", () => {
  it("refuses paying, payslips and salary changes in a closed month", async () => {
    const closedPay = { month: CLOSED, paidOn: "2026-11-18", method: "cash" };
    expect(await status("POST", `/api/v1/finance/payroll/usr_karim/pay`, TANVIR, closedPay)).toBe(409);
    expect(await status("POST", "/api/v1/finance/payroll/pay", TANVIR, { ...closedPay, items: [{ userId: "usr_karim" }] })).toBe(409);
    expect(await status("POST", `/api/v1/finance/payroll/${MISBAH}/payslip`, TANVIR, { month: CLOSED })).toBe(409);
    expect(await status("POST", "/api/v1/finance/payroll/payslips", TANVIR, { month: CLOSED, userIds: [MISBAH] })).toBe(409);
    expect(await status("PUT", `/api/v1/people/${MISBAH}/salary`, TANVIR, { monthlyPoisha: 90_000_00, effectiveFrom: CLOSED })).toBe(409);
  });
});

describe("salary on the profile", () => {
  it("sets a salary from a month, keeps history, replaces a same-month change softly and audits without the amount", async () => {
    const first = await json<PersonSalary>("PUT", `/api/v1/people/${MISBAH}/salary`, { as: TANVIR, body: { monthlyPoisha: 90_000_00, effectiveFrom: "2026-12" } });
    expect(first.history[0]).toMatchObject({ monthlyPoisha: 90_000_00, effectiveFrom: "2026-12", setBy: { id: TANVIR } });
    expect(first.current?.effectiveFrom).not.toBe("2026-12"); // not in force until December
    const second = await json<PersonSalary>("PUT", `/api/v1/people/${MISBAH}/salary`, { as: TANVIR, body: { monthlyPoisha: 92_000_00, effectiveFrom: "2026-12" } });
    expect(second.history.filter((h) => h.effectiveFrom === "2026-12").map((h) => h.monthlyPoisha)).toEqual([92_000_00]);
    const kept = await db().select().from(schema.salaries).where(and(eq(schema.salaries.userId, MISBAH), eq(schema.salaries.effectiveFrom, "2026-12-01"))).all();
    expect(kept).toHaveLength(2);
    expect(kept.filter((k) => k.deletedAt !== null)).toHaveLength(1);
    const dec = await json<Payroll>("GET", "/api/v1/finance/payroll?month=2026-12", { as: TANVIR });
    expect(dec.rows.find((r) => r.person.id === MISBAH)?.monthlyPoisha).toBe(92_000_00);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "finance.salary_changed")).all();
    expect(audit).toHaveLength(2);
    expect(audit.every((a) => !a.details.includes("92,000") && !a.details.includes("90,000"))).toBe(true);
    expect(await status("PUT", `/api/v1/people/${MISBAH}/salary`, TANVIR, { monthlyPoisha: 0, effectiveFrom: "2026-12" })).toBe(400);
    expect(await status("PUT", "/api/v1/people/usr_nobody/salary", TANVIR, { monthlyPoisha: 1_00, effectiveFrom: "2026-12" })).toBe(404);
  });

  it("audits a Superadmin viewing someone else's salary, not your own", async () => {
    const before = (await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "finance.record_viewed"), eq(schema.auditLog.targetId, AYESHA))).all()).length;
    await json("GET", `/api/v1/people/${AYESHA}/salary`, { as: TANVIR });
    await json("GET", `/api/v1/people/${AYESHA}/salary`, { as: AYESHA });
    const after = (await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "finance.record_viewed"), eq(schema.auditLog.targetId, AYESHA))).all()).length;
    expect(after - before).toBe(1);
  });
});
