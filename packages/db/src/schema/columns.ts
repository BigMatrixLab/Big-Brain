import { integer, text } from "drizzle-orm/sqlite-core";

/*
 * Column helpers shared by every module schema (docs/08-database/README.md):
 * timestamps are Unix ms in UTC named *_at, Dhaka days are text named *_on,
 * money is integer poisha named *_poisha, ids are text.
 */

export const id = () => text("id").primaryKey();

/** created_at, updated_at, created_by. */
export const stamps = {
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  createdBy: text("created_by"),
};

/** deleted_at, deleted_by. Queries exclude soft-deleted rows by default. */
export const softDelete = {
  deletedAt: integer("deleted_at"),
  deletedBy: text("deleted_by"),
};
