import { schema, type Db } from "@big-brain/db";
import type { LibraryCategory } from "@big-brain/types";
import { asc, eq, sql } from "drizzle-orm";
import { invalid, notFound } from "../../common/errors";
import { newId } from "../../lib/ids";

// Library categories (document-hub-library-plan.md, Slice B). Retired ones stay on old documents.

/** The eight categories every install starts with. Same ids as migration 0013. */
export const LIBRARY_CATEGORY_SEEDS: { id: string; name: string }[] = [
  { id: "lcat_mou", name: "MoU" },
  { id: "lcat_nda", name: "NDA" },
  { id: "lcat_contract", name: "Contract" },
  { id: "lcat_funding_application", name: "Funding application" },
  { id: "lcat_funding_document", name: "Funding document" },
  { id: "lcat_disbursement_form", name: "Disbursement form" },
  { id: "lcat_invoice", name: "Invoice" },
  { id: "lcat_other", name: "Other" },
];

type CategoryRow = typeof schema.libraryCategories.$inferSelect;

function toCategory(row: CategoryRow): LibraryCategory {
  return { id: row.id, name: row.name, position: row.position, retired: row.retiredAt !== null };
}

export async function listCategories(db: Db): Promise<LibraryCategory[]> {
  const rows = await db.select().from(schema.libraryCategories).orderBy(asc(schema.libraryCategories.position), asc(schema.libraryCategories.name)).all();
  return rows.map(toCategory);
}

async function assertNameFree(db: Db, name: string, exceptId?: string): Promise<void> {
  const rows = await db.select({ id: schema.libraryCategories.id }).from(schema.libraryCategories).where(sql`lower(${schema.libraryCategories.name}) = ${name.toLowerCase()}`).all();
  if (rows.some((r) => r.id !== exceptId)) invalid("That category name is already used.", { name: "Pick a name no other category uses." });
}

export async function createCategory(db: Db, actorId: string, name: string): Promise<LibraryCategory> {
  await assertNameFree(db, name);
  const last = await db.select({ max: sql<number | null>`max(${schema.libraryCategories.position})` }).from(schema.libraryCategories).get();
  const row = { id: newId("lcat"), name, position: (last?.max ?? -1) + 1, retiredAt: null, createdAt: Date.now(), createdBy: actorId };
  await db.insert(schema.libraryCategories).values(row);
  return toCategory(row);
}

export async function updateCategory(db: Db, id: string, input: { name?: string; position?: number; retired?: boolean }): Promise<LibraryCategory> {
  const row = await db.select().from(schema.libraryCategories).where(eq(schema.libraryCategories.id, id)).get();
  if (!row) notFound("That category");
  if (input.name !== undefined) await assertNameFree(db, input.name, id);
  const next: Partial<CategoryRow> = {};
  if (input.name !== undefined) next.name = input.name;
  if (input.position !== undefined) next.position = input.position;
  if (input.retired !== undefined) next.retiredAt = input.retired ? (row.retiredAt ?? Date.now()) : null;
  if (Object.keys(next).length > 0) await db.update(schema.libraryCategories).set(next).where(eq(schema.libraryCategories.id, id));
  return toCategory({ ...row, ...next });
}
