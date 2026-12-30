import { schema, type Db } from "@big-brain/db";
import { inPersonalOrder, mergeOrder } from "@big-brain/shared";
import { and, eq } from "drizzle-orm";

// The order a person gave a list (table personal_orders). Theirs alone: it changes nothing for anyone else, so it has
// no history and no audit row, like notification preferences.

const t = schema.personalOrders;
export type OrderedList = (typeof t.$inferSelect)["list"];

/** The saved ids, or none while the person has not arranged the list (1 query). */
export async function savedOrder(db: Db, userId: string, list: OrderedList): Promise<string[]> {
  const row = await db.select({ ids: t.itemIds }).from(t).where(and(eq(t.userId, userId), eq(t.list, list))).get();
  return row?.ids ?? [];
}

/** Saves a new arrangement. `rows` is everything the person can see in the list now, in the list's own order (2 queries). */
export async function saveOrder(db: Db, userId: string, list: OrderedList, rows: readonly { id: string }[], arranged: readonly string[]): Promise<void> {
  const before = inPersonalOrder(rows, await savedOrder(db, userId, list)).map((r) => r.id);
  const values = { itemIds: mergeOrder(before, arranged), updatedAt: Date.now() };
  await db.insert(t).values({ userId, list, ...values }).onConflictDoUpdate({ target: [t.userId, t.list], set: values });
}
