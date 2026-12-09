import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// Tables for the documents module (docs/08-database/README.md). Owned by apps/api/src/modules/documents.

// Shapes of the JSON columns. They match DocumentFieldDef and DocumentFields in packages/types
// (this package does not depend on it).
interface DocumentFieldDef {
  id: string;
  label: string;
  kind: "text" | "longtext" | "date" | "money" | "month" | "number" | "choice" | "items";
  required: boolean;
  hint?: string;
  prefilled?: boolean;
  options?: string[];
}
type DocumentFields = Record<string, string | number>;

/** Seeded list of document types. `id` and `key` are the same slug ("offer-letter"). */
export const documentTypes = sqliteTable("document_types", {
  id: id(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  templateKey: text("template_key").notNull(),
  /**
   * "person": issued to someone in Big Brain. "none": not tied to a person (vouchers, invoices, orders,
   * office orders); `party_field` names who it is for. "client" is an old value that was never used; read it as "none".
   * No CHECK constraint: the enum is enforced in TypeScript only.
   */
  subject: text("subject", { enum: ["person", "client", "none"] }).notNull().default("person"),
  /** For subject "none": the field id that names the payee, client, vendor or audience. */
  partyField: text("party_field"),
  description: text("description").notNull().default(""),
  /** Department part of the reference number: HR, FIN, ADM (orders, notices), PRC (procurement) or SAL (sales). */
  department: text("department", { enum: ["HR", "FIN", "ADM", "PRC", "SAL"] }).notNull(),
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
    /** The person it is issued to. Null for types not tied to a person, and for drafts without a person yet. */
    subjectUserId: text("subject_user_id"),
    /** For types not tied to a person: the party (payee, client, vendor, audience), copied from the fields for search and the Hub. */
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
    /**
     * The Superadmin picked as signer at issue time, and a snapshot of their name, role name and signature file
     * then, so later changes never alter an issued document. All null: the entity's default signatory (signatory_id).
     */
    signatoryUserId: text("signatory_user_id"),
    signatoryName: text("signatory_name"),
    signatoryTitle: text("signatory_title"),
    signatorySignatureFileId: text("signatory_signature_file_id"),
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
    /** Hub category. Null: the default for its type (HR letters, Payroll). */
    categoryId: text("category_id"),
    projectId: text("project_id"),
    opportunityId: text("opportunity_id"),
    notes: text("notes"),
    /** Dhaka day, "YYYY-MM-DD". Superadmins are reminded 30 and 7 days before. */
    expiresOn: text("expires_on"),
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
    /** Hub category. Null: Personal files. */
    categoryId: text("category_id"),
    entityId: text("entity_id"),
    projectId: text("project_id"),
    notes: text("notes"),
    expiresOn: text("expires_on"),
    archivedAt: integer("archived_at"),
    updatedAt: integer("updated_at"),
  },
  (t) => [index("person_files_user_idx").on(t.userId)],
);

/** Where Hub items are filed. One level of sub-categories. Seeded with the defaults (DEFAULT_CATEGORY_IDS). */
export const documentCategories = sqliteTable("document_categories", {
  id: id(),
  name: text("name").notNull(),
  parentId: text("parent_id"),
  position: integer("position").notNull().default(0),
  retiredAt: integer("retired_at"),
  createdAt: integer("created_at").notNull(),
});

/** The organisation's own paperwork: MoUs, NDAs, contracts, funding documents. */
export const libraryItems = sqliteTable(
  "library_items",
  {
    id: id(),
    title: text("title").notNull(),
    categoryId: text("category_id").notNull(),
    /** "solutions", "lab" or "both". */
    entity: text("entity").notNull(),
    counterparty: text("counterparty"),
    personId: text("person_id"),
    projectId: text("project_id"),
    opportunityId: text("opportunity_id"),
    signedOn: text("signed_on"),
    expiresOn: text("expires_on"),
    notes: text("notes"),
    /** Superadmins only. */
    confidential: integer("confidential", { mode: "boolean" }).notNull().default(false),
    archivedAt: integer("archived_at"),
    /** Deleted (hidden everywhere, files kept). A confidential file is deleted only after a second Superadmin approves. */
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedBy: text("updated_by"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("library_items_category_idx").on(t.categoryId), index("library_items_expires_idx").on(t.expiresOn)],
);

/**
 * A Superadmin's request to delete a confidential organisation file. It waits until another Superadmin
 * approves it; the person who asked cannot approve their own request.
 */
export const libraryDeletionRequests = sqliteTable(
  "library_deletion_requests",
  {
    id: id(),
    itemId: text("item_id").notNull(),
    /** The title when it was asked, so notices and the audit line still read once the file is gone. */
    itemTitle: text("item_title").notNull(),
    requestedBy: text("requested_by").notNull(),
    requestedAt: integer("requested_at").notNull(),
    status: text("status", { enum: ["pending", "approved", "declined", "withdrawn"] }).notNull(),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
    /** Why it was declined. */
    note: text("note"),
  },
  (t) => [index("library_deletion_requests_item_idx").on(t.itemId, t.status)],
);

/**
 * Someone asked for a letter or certificate from My documents. An Admin or Superadmin issues it from the Hub (the
 * document then shows in the person's documents) or declines it with a reason; the person can withdraw it while
 * it waits. Requests are kept as the person's history.
 */
export const documentRequests = sqliteTable(
  "document_requests",
  {
    id: id(),
    userId: text("user_id").notNull(),
    documentTypeId: text("document_type_id").notNull(),
    purpose: text("purpose").notNull(),
    note: text("note"),
    status: text("status", { enum: ["pending", "issued", "declined", "withdrawn"] }).notNull().default("pending"),
    /** The issued document. */
    documentId: text("document_id"),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
    declineReason: text("decline_reason"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("document_requests_user_idx").on(t.userId, t.createdAt), index("document_requests_status_idx").on(t.status, t.createdAt)],
);

/** Each upload to an organisation file is a new version; earlier ones are kept. */
export const libraryFiles = sqliteTable(
  "library_files",
  {
    id: id(),
    itemId: text("item_id").notNull(),
    fileId: text("file_id").notNull(),
    version: integer("version").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    uploadedAt: integer("uploaded_at").notNull(),
  },
  (t) => [index("library_files_item_idx").on(t.itemId)],
);

/** Free tags on any Hub item. `item_kind` is "issued", "upload" or "library". */
export const documentTagLinks = sqliteTable(
  "document_tag_links",
  {
    itemKind: text("item_kind").notNull(),
    itemId: text("item_id").notNull(),
    tag: text("tag").notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemKind, t.itemId, t.tag] }), index("document_tag_links_tag_idx").on(t.tag)],
);

/** A Superadmin renamed or moved someone's own file. The owner sees it as a notice for 30 days or until dismissed. */
export const fileChanges = sqliteTable(
  "file_changes",
  {
    id: id(),
    personFileId: text("person_file_id").notNull(),
    ownerId: text("owner_id").notNull(),
    field: text("field", { enum: ["title", "category"] }).notNull(),
    oldValue: text("old_value").notNull(),
    newValue: text("new_value").notNull(),
    actorId: text("actor_id").notNull(),
    at: integer("at").notNull(),
    dismissedAt: integer("dismissed_at"),
  },
  (t) => [index("file_changes_owner_idx").on(t.ownerId, t.at)],
);

/** Expiry reminders already sent (30 and 7 days before), so reruns never send twice. */
export const documentExpiryReminders = sqliteTable(
  "document_expiry_reminders",
  {
    itemKind: text("item_kind").notNull(),
    itemId: text("item_id").notNull(),
    daysBefore: integer("days_before").notNull(),
    expiresOn: text("expires_on").notNull(),
    sentAt: integer("sent_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemKind, t.itemId, t.daysBefore, t.expiresOn] })],
);

/**
 * A person's own folders in the Documents explorer. A folder only files things for its owner: the documents
 * themselves are never copied or moved, and nobody else's folders change when this one does.
 */
export const explorerFolders = sqliteTable(
  "explorer_folders",
  {
    id: id(),
    ownerId: text("owner_id").notNull(),
    /** Null: at the top level. */
    parentId: text("parent_id"),
    name: text("name").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("explorer_folders_owner_idx").on(t.ownerId, t.parentId)],
);

/** Which of the owner's folders holds a document. No row: the document sits at the top level ("unfiled"). `item_kind` is "issued", "upload" or "library". */
export const explorerPlacements = sqliteTable(
  "explorer_placements",
  {
    ownerId: text("owner_id").notNull(),
    itemKind: text("item_kind").notNull(),
    itemId: text("item_id").notNull(),
    folderId: text("folder_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.itemKind, t.itemId] }), index("explorer_placements_folder_idx").on(t.folderId)],
);

/** The owner lets `viewerId` look at their explorer (read-only). The viewer's level must be at least the owner's when it is read. */
export const explorerShares = sqliteTable(
  "explorer_shares",
  {
    ownerId: text("owner_id").notNull(),
    viewerId: text("viewer_id").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.viewerId] }), index("explorer_shares_viewer_idx").on(t.viewerId)],
);
