import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// Tables for the documents module (docs/08-database/README.md). Owned by apps/api/src/modules/documents.

// Shapes of the JSON columns. They match DocumentFieldDef and DocumentFields in packages/types
// (this package does not depend on it).
interface DocumentFieldDef {
  id: string;
  label: string;
  kind: "text" | "longtext" | "date" | "money" | "month";
  required: boolean;
  hint?: string;
  prefilled?: boolean;
}
type DocumentFields = Record<string, string | number>;

/** Seeded list of document types. `id` and `key` are the same slug ("offer-letter"). */
export const documentTypes = sqliteTable("document_types", {
  id: id(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  templateKey: text("template_key").notNull(),
  subject: text("subject", { enum: ["person", "client"] }).notNull().default("person"),
  description: text("description").notNull().default(""),
  /** Department part of the reference number: "HR" or "FIN". */
  department: text("department", { enum: ["HR", "FIN"] }).notNull(),
  /** Field definitions (DocumentFieldDef[]). */
  fields: text("fields", { mode: "json" }).$type<DocumentFieldDef[]>().notNull(),
  /** Entities that have a template: ["solutions", "lab"]. */
  entityIds: text("entity_ids", { mode: "json" }).$type<string[]>().notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const signatories = sqliteTable("signatories", {
  id: id(),
  entityId: text("entity_id").notNull(),
  name: text("name").notNull(),
  title: text("title").notNull(),
  signatureFileId: text("signature_file_id"),
});

/**
 * One sequence per entity per year, shared by every document type: BMS/HR/2026/0142 and
 * BMS/FIN/2026/0143 follow each other. `document_type_id` is therefore always "all".
 * Incremented in the same batch as the issue.
 */
export const referenceCounters = sqliteTable(
  "reference_counters",
  {
    entityId: text("entity_id").notNull(),
    documentTypeId: text("document_type_id").notNull().default("all"),
    year: integer("year").notNull(),
    nextNumber: integer("next_number").notNull(),
  },
  (t) => [primaryKey({ columns: [t.entityId, t.documentTypeId, t.year] })],
);

export const documents = sqliteTable(
  "documents",
  {
    id: id(),
    documentTypeId: text("document_type_id").notNull(),
    /** Null while a draft has no entity yet. */
    entityId: text("entity_id"),
    subjectUserId: text("subject_user_id"),
    clientName: text("client_name"),
    /** "BMS/HR/2026/0142". Unique; null for drafts. */
    referenceNo: text("reference_no"),
    /**
     * "solutions/2026/142": the entity, year and counter number behind reference_no. Unique, so two issues
     * that read the same counter cannot both succeed (the second batch rolls back and retries).
     */
    referenceKey: text("reference_key"),
    /** Dhaka day, "YYYY-MM-DD". */
    issueOn: text("issue_on"),
    /** Field values; money in integer poisha. Locked once issued. */
    data: text("data", { mode: "json" }).$type<DocumentFields>().notNull(),
    signatoryId: text("signatory_id"),
    fileId: text("file_id"),
    /** SHA-256 of the stable JSON of the issued data. */
    sha256: text("sha256"),
    status: text("status", { enum: ["draft", "issued", "revoked", "superseded"] }).notNull().default("draft"),
    revision: integer("revision").notNull().default(1),
    supersedesId: text("supersedes_id"),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    issuedBy: text("issued_by"),
    issuedAt: integer("issued_at"),
    revokedBy: text("revoked_by"),
    revokedAt: integer("revoked_at"),
    revokeReason: text("revoke_reason"),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [
    uniqueIndex("documents_reference_idx").on(t.referenceNo),
    uniqueIndex("documents_reference_key_idx").on(t.referenceKey),
    index("documents_subject_idx").on(t.subjectUserId),
    index("documents_status_idx").on(t.status, t.issuedAt),
  ],
);

export const documentHistory = sqliteTable(
  "document_history",
  {
    id: id(),
    documentId: text("document_id").notNull(),
    action: text("action", { enum: ["created", "draft_saved", "discarded", "restored", "issued", "revoked", "revised"] }).notNull(),
    oldValue: text("old_value", { mode: "json" }).$type<Record<string, unknown>>(),
    newValue: text("new_value", { mode: "json" }).$type<Record<string, unknown>>(),
    actorId: text("actor_id").notNull(),
    at: integer("at").notNull(),
  },
  (t) => [index("document_history_doc_idx").on(t.documentId, t.at)],
);

/** Uploaded CVs, NID scans, contracts and similar. Private to the person, Admins and Superadmins. */
export const personFiles = sqliteTable(
  "person_files",
  {
    id: id(),
    userId: text("user_id").notNull(),
    fileId: text("file_id").notNull(),
    title: text("title").notNull(),
    kind: text("kind", { enum: ["cv", "nid", "certificate", "contract", "other"] }).notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    uploadedAt: integer("uploaded_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [index("person_files_user_idx").on(t.userId)],
);
