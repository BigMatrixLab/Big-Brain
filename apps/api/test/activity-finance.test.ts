import { schema } from "@big-brain/db";
import type { ExpenseRequest, FinanceTransaction, FundSheet, LeaveRequest } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { clock } from "../src/modules/finance/rules";
import { seed as leaveSeed } from "../src/modules/leave/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Superadmin activity events from Finance and Leave (feature-plan.md, "Superadmin activity email").
// Each action writes one activity_events row in the same batch; refused actions write none.
// Clock: Wed 18 Nov 2026 in Dhaka.

const TANVIR = "usr_tanvir";
const MONIR = "usr_monir";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const FARHAN = "usr_farhan";
const FUND = "fund_sol_operating";

const rows = async (event: string) => (await db().select().from(schema.activityEvents).where(eq(schema.activityEvents.event, event)).all()).sort((a, b) => a.createdAt - b.createdAt);
const count = async () => (await db().select().from(schema.activityEvents).all()).length;

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
  await seedModule(leaveSeed);
});

describe("finance activity", () => {
  let request: ExpenseRequest;
  let other: ExpenseRequest;

  it("records finance.expense_submitted", async () => {
    request = await json<ExpenseRequest>("POST", "/api/v1/me/expense-requests", {
      as: MISBAH,
      body: { purpose: "Domain renewal", amountPoisha: 12_500_00, expenseDate: "2026-11-17", category: "other", projectId: "prj_scriptor", suggestedHead: "Software", receipt: { name: "d.pdf", sizeBytes: 9_000, contentType: "application/pdf" } },
    });
    other = await json<ExpenseRequest>("POST", "/api/v1/me/expense-requests", {
      as: MISBAH,
      body: { purpose: "Hosting", amountPoisha: 2_000_00, expenseDate: "2026-11-17", category: "other", projectId: "prj_scriptor", suggestedHead: "Software", receipt: { name: "h.pdf", sizeBytes: 9_000, contentType: "application/pdf" } },
    });
    const [row] = await rows("finance.expense_submitted");
    expect(row).toMatchObject({ actorId: MISBAH, text: "submitted an expense request of ৳12,500.00 for Scriptor", place: "Scriptor", link: `/finance/requests/?id=${request.id}` });
  });

  it("writes nothing for refused finance actions", async () => {
    const before = await count();
    expect((await call("POST", "/api/v1/me/expense-requests", { as: MISBAH, body: { purpose: "x", amountPoisha: 10.5, expenseDate: "2026-11-17", category: "other" } })).status).toBe(400);
    expect((await call("POST", `/api/v1/expense-requests/${request.id}/approve`, { as: MISBAH })).status).toBe(403);
    expect((await call("POST", `/api/v1/funds/${FUND}/transactions`, { as: MISBAH, body: { direction: "income", occurredOn: "2026-11-05", description: "x", amountPoisha: 100 } })).status).toBe(403);
    expect((await call("POST", "/api/v1/finance/months/2026-11/close", { as: TANVIR })).status).toBe(409);
    expect(await count()).toBe(before);
  });

  it("records finance.expense_approved, rejected and paid", async () => {
    await json("POST", `/api/v1/expense-requests/${request.id}/approve`, { as: TANVIR });
    const [approved] = await rows("finance.expense_approved");
    expect(approved).toMatchObject({ actorId: TANVIR, text: "approved Misbah Khan's expense request of ৳12,500.00", link: `/finance/requests/?id=${request.id}` });

    const sheet = await json<FundSheet>("GET", `/api/v1/funds/${FUND}`, { as: TANVIR });
    const software = sheet.fund.heads.find((h) => h.name === "Software");
    if (!software) throw new Error("head missing");
    await json("POST", `/api/v1/expense-requests/${request.id}/mark-paid`, { as: MONIR, body: { fundId: FUND, budgetHeadId: software.id } });
    const [paid] = await rows("finance.expense_paid");
    expect(paid).toMatchObject({ actorId: MONIR, text: `marked as paid Misbah Khan's expense request of ৳12,500.00 from ${sheet.fund.name}`, place: sheet.fund.name });

    await json("POST", `/api/v1/expense-requests/${other.id}/reject`, { as: TANVIR, body: { reason: "Use the free tier first." } });
    const [rejected] = await rows("finance.expense_rejected");
    expect(rejected).toMatchObject({ actorId: TANVIR, text: "rejected Misbah Khan's expense request of ৳2,000.00" });
    expect(rejected?.text).not.toContain("free tier");

    // A second decision on the same request is refused and adds nothing.
    const before = await count();
    expect((await call("POST", `/api/v1/expense-requests/${other.id}/approve`, { as: TANVIR })).status).toBe(409);
    expect(await count()).toBe(before);
  });

  it("records finance.transaction_recorded and finance.transaction_edited", async () => {
    const created = await json<FinanceTransaction>("POST", `/api/v1/funds/${FUND}/transactions`, {
      as: TANVIR,
      body: { direction: "income", occurredOn: "2026-11-03", description: "Retainer", amountPoisha: 1_00_000_00 },
    });
    const sheet = await json<FundSheet>("GET", `/api/v1/funds/${FUND}`, { as: TANVIR });
    const [recorded] = await rows("finance.transaction_recorded");
    expect(recorded).toMatchObject({ actorId: TANVIR, text: `recorded an income transaction of ৳1,00,000.00 in ${sheet.fund.name}`, place: sheet.fund.name, link: `/finance/fund/?id=${FUND}` });

    await json("PATCH", `/api/v1/transactions/${created.id}`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-11-03", description: "Retainer", amountPoisha: 1_25_000_00 } });
    const [edited] = await rows("finance.transaction_edited");
    expect(edited).toMatchObject({ actorId: TANVIR, text: `edited a transaction of ৳1,25,000.00 in ${sheet.fund.name}` });

    const before = await count();
    expect((await call("POST", `/api/v1/funds/${FUND}/transactions`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-11-25", description: "x", amountPoisha: 100 } })).status).toBe(400);
    expect(await count()).toBe(before);
  });

  it("records finance.month_reopened and finance.month_closed", async () => {
    await json("POST", "/api/v1/finance/months/2026-08/reopen", { as: TANVIR, body: { reason: "Correct a payee name." } });
    expect(await rows("finance.month_reopened")).toMatchObject([{ actorId: TANVIR, text: "reopened August 2026", place: "Finance", link: "/finance/" }]);
    await json("POST", "/api/v1/finance/months/2026-08/close", { as: TANVIR });
    expect(await rows("finance.month_closed")).toMatchObject([{ actorId: TANVIR, text: "closed August 2026" }]);
  });

  it("records finance.budget_head_changed only when a head changes", async () => {
    const before = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_seed", { as: TANVIR });
    const equipment = before.fund.heads.find((h) => h.name === "Equipment");
    if (!equipment) throw new Error("head missing");
    const f = before.fund;
    const body = { name: f.name, type: f.type, source: f.source, entityId: f.entityId, totalPoisha: f.totalPoisha, startsOn: f.startsOn, endsOn: f.endsOn };
    await json("PATCH", "/api/v1/funds/fund_lab_seed", { as: TANVIR, body: { ...body, heads: [{ id: equipment.id, name: "Equipment", allocatedPoisha: equipment.allocatedPoisha }] } });
    expect(await rows("finance.budget_head_changed")).toHaveLength(0);
    await json("PATCH", "/api/v1/funds/fund_lab_seed", { as: TANVIR, body: { ...body, heads: [{ id: equipment.id, name: "Equipment", allocatedPoisha: equipment.allocatedPoisha + 5_000_00 }] } });
    const [row] = await rows("finance.budget_head_changed");
    expect(row).toMatchObject({ actorId: TANVIR, text: `changed the budget head Equipment in ${f.name}`, place: f.name, link: "/finance/fund/?id=fund_lab_seed" });
    expect(row?.text).not.toMatch(/৳/);
  });

  // No endpoint pays a salary yet (only seeded payments), so there is no call site to wire.
  it.todo("records finance.salary_paid with no salary figure once a salary payment endpoint exists");

  it("never puts a salary figure in finance or leave activity text", async () => {
    const all = await db().select().from(schema.activityEvents).all();
    for (const r of all) expect(r.text.toLowerCase(), r.event).not.toContain("salary");
  });
});

describe("leave activity", () => {
  it("records leave.requested", async () => {
    const r = await json<LeaveRequest>("POST", "/api/v1/leave/requests", { as: MISBAH, body: { typeId: "lvt_casual", start: "2026-12-06", end: "2026-12-07", part: "full", reason: "Moving house." } });
    const [row] = await rows("leave.requested");
    expect(row).toMatchObject({ actorId: MISBAH, text: "asked for 2 days of casual leave, Sun 6 Dec to Mon 7 Dec", place: "Leave", link: `/leave/?tab=requests&request=${r.id}` });
    expect(row?.text).not.toContain("Misbah");
    const before = await count();
    expect((await call("POST", "/api/v1/leave/requests", { as: MISBAH, body: { typeId: "lvt_casual", start: "2026-12-07", end: "2026-12-08", part: "full", reason: "Overlaps." } })).status).toBe(400);
    expect(await count()).toBe(before);
  });

  it("records leave.approved and refuses a Member", async () => {
    const before = await count();
    expect((await call("POST", "/api/v1/leave/requests/lvr_nadia_pending/approve", { as: FARHAN, body: {} })).status).toBe(403);
    expect(await count()).toBe(before);
    await json("POST", "/api/v1/leave/requests/lvr_nadia_pending/approve", { as: TANVIR, body: {} });
    const [row] = await rows("leave.approved");
    expect(row).toMatchObject({ actorId: TANVIR, text: "approved Nadia Karim's 2 days of casual leave, Mon 23 Nov to Tue 24 Nov", place: "Leave" });
  });

  it("records leave.declined", async () => {
    const r = await json<LeaveRequest>("POST", "/api/v1/leave/requests", { as: MISBAH, body: { typeId: "lvt_casual", start: "2026-12-20", end: "2026-12-20", part: "full", reason: "Errand." } });
    await json("POST", `/api/v1/leave/requests/${r.id}/decline`, { as: TANVIR, body: { note: "Release week, please move it." } });
    const [row] = await rows("leave.declined");
    expect(row).toMatchObject({ actorId: TANVIR, text: "declined Misbah Khan's 1 day of casual leave, Sun 20 Dec" });
    expect(row?.text).not.toContain("Release week");
  });

  it("records leave.cancelled, by the person and by a Superadmin", async () => {
    await json("POST", "/api/v1/leave/requests/lvr_farhan_next_month/cancel", { as: FARHAN, body: {} });
    await json("POST", "/api/v1/leave/requests/lvr_tahmina_this_week/cancel", { as: TANVIR, body: { note: "Needed for the audit week." } });
    const list = await rows("leave.cancelled");
    expect(list.map((r) => r.text)).toEqual([
      expect.stringMatching(/^cancelled their 3 days of annual leave/),
      expect.stringMatching(/^cancelled Tahmina .*'s .* of annual leave/),
    ]);
    expect(list.map((r) => r.actorId)).toEqual([FARHAN, TANVIR]);
    expect(list[1]?.text).not.toContain("audit week");
  });

  it("records leave.recorded and writes nothing when it is refused", async () => {
    const body = { userId: NADIA, typeId: "lvt_sick", start: "2026-11-09", end: "2026-11-10", reason: "Was ill." };
    const before = await count();
    expect((await call("POST", "/api/v1/leave/records", { as: FARHAN, body })).status).toBe(403);
    expect((await call("POST", "/api/v1/leave/records", { as: TANVIR, body: { ...body, userId: TANVIR } })).status).toBe(400);
    expect(await count()).toBe(before);
    await json("POST", "/api/v1/leave/records", { as: TANVIR, body });
    const [row] = await rows("leave.recorded");
    expect(row).toMatchObject({ actorId: TANVIR, place: "Leave" });
    expect(row?.text).toMatch(/^recorded 2 days of sick leave, Mon 9 Nov to Tue 10 Nov for Nadia Karim$/);
  });
});

