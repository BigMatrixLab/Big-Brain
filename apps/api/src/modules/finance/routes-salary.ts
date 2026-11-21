import { schema, type Db } from "@big-brain/db";
import type { EntityId, Payslip, SalaryLine, SalaryMonth } from "@big-brain/types";
import { and, desc, eq, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { notFound } from "../../common/errors";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { requireViewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { monthOfDay, salaryLines, todayDhaka } from "./rules";

// The signed-in person's own salary months and payslips (docs/07-api, "Finance").
// Salary amounts are private: never audited here (own data) and never written to any log.
export const routes = new Hono<AppEnv>();

/** Id of the not-yet-paid month, deterministic so a payslip link keeps working: "sal_<user>_202611". */
export function pendingSalaryId(userId: string, month: string): string {
  return `sal_${userId.replace(/^usr_/, "")}_${month.replace("-", "")}`;
}

/** Fixed monthly salary in force on a Dhaka day, or null. */
export async function salaryOn(db: Db, userId: string, day: string): Promise<number | null> {
  const row = await db
    .select({ monthly: schema.salaries.monthlyPoisha })
    .from(schema.salaries)
    .where(and(eq(schema.salaries.userId, userId), lte(schema.salaries.effectiveFrom, day), isNull(schema.salaries.deletedAt)))
    .orderBy(desc(schema.salaries.effectiveFrom))
    .limit(1)
    .get();
  return row?.monthly ?? null;
}

type PaymentRow = typeof schema.salaryPayments.$inferSelect;

function paidMonth(p: PaymentRow): SalaryMonth {
  return { id: p.id, month: p.month, grossPoisha: p.grossPoisha, deductionsPoisha: p.deductionsPoisha, netPoisha: p.amountPoisha, status: "paid", paidOn: p.paidOn };
}

/** Recorded payments plus the current month as pending when a salary is set and it is not paid yet. */
async function salaryMonths(db: Db, userId: string): Promise<{ months: SalaryMonth[]; payments: PaymentRow[] }> {
  const payments = await db.select().from(schema.salaryPayments).where(eq(schema.salaryPayments.userId, userId)).all();
  const months = payments.map(paidMonth);
  const current = monthOfDay(todayDhaka());
  if (!payments.some((p) => p.month === current)) {
    const gross = await salaryOn(db, userId, `${current}-28`);
    if (gross !== null) months.push({ id: pendingSalaryId(userId, current), month: current, grossPoisha: gross, deductionsPoisha: 0, netPoisha: gross, status: "pending", paidOn: null });
  }
  return { months: months.sort((a, b) => b.month.localeCompare(a.month)), payments };
}

routes.get("/v1/me/salary", async (c) => {
  const viewer = requireViewer(c);
  return c.json((await salaryMonths(c.var.db, viewer.id)).months);
});

routes.get("/v1/me/salary/:id", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const id = c.req.param("id");
  const { months, payments } = await salaryMonths(db, viewer.id);
  const month = months.find((m) => m.id === id);
  if (!month) notFound("That payslip");
  const payment = payments.find((p) => p.id === id);
  const user = await db.select({ title: schema.users.title }).from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  const entity = await db.select({ id: schema.userEntities.entityId }).from(schema.userEntities).where(eq(schema.userEntities.userId, viewer.id)).orderBy(schema.userEntities.entityId).limit(1).get();
  const refs = await loadPersonRefs(db, new URL(c.req.url).origin, [viewer.id]);
  const person = refOrPlaceholder(refs, viewer.id);
  const lines: SalaryLine[] = payment ? payment.lines : salaryLines(month.grossPoisha);
  const doc = payment?.payslipDocumentId
    ? await db
        .select({ reference: schema.documents.referenceNo })
        .from(schema.documents)
        .where(and(eq(schema.documents.id, payment.payslipDocumentId), eq(schema.documents.status, "issued")))
        .get()
    : undefined;
  const body: Payslip = {
    ...month,
    person,
    title: user?.title ?? person.role.name,
    entityId: (entity?.id ?? "solutions") as EntityId,
    lines,
    paymentNote: payment?.paymentNote ?? null,
    documentReference: doc?.reference ?? null,
    documentId: doc ? (payment?.payslipDocumentId ?? null) : null,
    method: payment?.method ?? null,
  };
  return c.json(body);
});
