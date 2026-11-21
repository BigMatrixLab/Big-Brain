import { schema } from "@big-brain/db";
import type { MonthKey, PayrollBulkResult } from "@big-brain/types";
import { payslipFields } from "@big-brain/shared";
import { payrollBulkPayslipInput, payrollPayslipInput } from "@big-brain/validation";
import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { conflict, HttpError, notFound } from "../../common/errors";
import { apiOrigin, loadPeople } from "../../common/people";
import type { Viewer } from "../../common/session";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { issueDocument, saveDraft, setDraftDiscarded } from "../documents/mutations";
import { loadPayroll, monthLock, payslipEntity } from "./payroll-data";
import { PAYROLL_ONLY } from "./routes-payroll";
import { monthName } from "./rules";

// Generate payslip (finance v2 plan, section 4): issues the payslip document through the Document
// Hub's own flow (letterhead, reference number, QR verification) and links it from the payment in
// the same batch as the issue. Superadmin only. About 15 queries per payslip.
export const routes = new Hono<AppEnv>();

/** Issues one person's payslip for a paid month and returns its reference. */
async function issuePayslip(c: Context<AppEnv>, viewer: Viewer, userId: string, month: MonthKey): Promise<string> {
  const db = c.var.db;
  const payment = await db
    .select()
    .from(schema.salaryPayments)
    .where(and(eq(schema.salaryPayments.userId, userId), eq(schema.salaryPayments.month, month)))
    .get();
  const person = (await loadPeople(db, apiOrigin(c), [userId])).get(userId) ?? notFound("That person");
  if (!payment) conflict(`Mark ${person.name} paid for ${monthName(month)} before you generate the payslip.`);
  if (payment.payslipDocumentId) {
    const doc = await db.select({ ref: schema.documents.referenceNo, status: schema.documents.status }).from(schema.documents).where(eq(schema.documents.id, payment.payslipDocumentId)).get();
    if (doc && doc.status !== "revoked") conflict(`${person.name} already has a payslip${doc.ref ? `, ${doc.ref},` : ""} for ${monthName(month)}.`);
  }
  const fields = payslipFields({
    month,
    position: person.title ?? person.role.name,
    grossPoisha: payment.grossPoisha,
    deductionsPoisha: payment.deductionsPoisha,
    lines: payment.lines,
  });
  const draftId = await saveDraft(db, viewer, { typeId: "payslip", entityId: payslipEntity(person), personId: userId, fields });
  try {
    const doc = await issueDocument(c, viewer, draftId, undefined, [
      db.update(schema.salaryPayments).set({ payslipDocumentId: draftId }).where(eq(schema.salaryPayments.id, payment.id)),
    ]);
    return doc.referenceNo ?? "";
  } catch (error) {
    await setDraftDiscarded(db, viewer, draftId, true);
    throw error;
  }
}

routes.post("/v1/finance/payroll/:userId/payslip", async (c) => {
  const viewer = requireLevel(c, "superadmin", PAYROLL_ONLY);
  const db = c.var.db;
  const { month } = await parseBody(c, payrollPayslipInput);
  const lock = await monthLock(db, month);
  if (lock) conflict(lock, { month });
  await issuePayslip(c, viewer, c.req.param("userId"), month);
  return c.json(await loadPayroll(db, apiOrigin(c), month));
});

routes.post("/v1/finance/payroll/payslips", async (c) => {
  const viewer = requireLevel(c, "superadmin", PAYROLL_ONLY);
  const input = await parseBody(c, payrollBulkPayslipInput);
  const lock = await monthLock(c.var.db, input.month);
  if (lock) conflict(lock, { month: input.month });
  const result: PayrollBulkResult = { done: [], skipped: [] };
  for (const userId of [...new Set(input.userIds)]) {
    try {
      await issuePayslip(c, viewer, userId, input.month);
      result.done.push(userId);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      result.skipped.push({ userId, reason: error.message });
    }
  }
  return c.json(result);
});
