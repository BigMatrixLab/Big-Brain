import { schema, type Db } from "@big-brain/db";
import { expenseNumber, FIRST_RECEIPT_NUMBER, nextNumber, receiptReference } from "@big-brain/shared";
import { and, eq, like } from "drizzle-orm";

/*
 * Expense register numbers. Expense numbers run per fund ("EXP-HT-001"); receipt
 * references run across all funds ("RCP-2001"). The unique index on
 * (fund_id, expense_no) refuses a duplicate if two Superadmins add at once.
 */

/** The next expense number for a fund with a code, or null without one (one query). */
export async function nextExpenseNo(db: Db, fundId: string, code: string | null): Promise<string | null> {
  if (!code) return null;
  const prefix = `EXP-${code}-`;
  const taken = await db.select({ no: schema.transactions.expenseNo }).from(schema.transactions).where(and(eq(schema.transactions.fundId, fundId), like(schema.transactions.expenseNo, `${prefix}%`))).all();
  return expenseNumber(code, nextNumber(taken.map((t) => t.no), prefix));
}

/** Hands out a fund's next expense numbers in order, for several rows in one batch (one query). */
export async function expenseNoSequence(db: Db, fundId: string, code: string | null): Promise<() => string | null> {
  if (!code) return () => null;
  const prefix = `EXP-${code}-`;
  const taken = await db.select({ no: schema.transactions.expenseNo }).from(schema.transactions).where(and(eq(schema.transactions.fundId, fundId), like(schema.transactions.expenseNo, `${prefix}%`))).all();
  let n = nextNumber(taken.map((t) => t.no), prefix);
  return () => expenseNumber(code, n++);
}

/** The next generated receipt reference (one query). */
export async function nextReceiptRef(db: Db): Promise<string> {
  const taken = await db.select({ ref: schema.transactions.receiptRef }).from(schema.transactions).where(like(schema.transactions.receiptRef, "RCP-%")).all();
  return receiptReference(nextNumber(taken.map((t) => t.ref), "RCP-", FIRST_RECEIPT_NUMBER));
}
