import type { EntityId, PersonRef } from "./core";

// Document Hub library (docs/01-product/document-hub-library-plan.md, Slice B; docs/07-api, "Library").

/** A library category. Retired categories stay on old documents but cannot be picked for new ones. */
export interface LibraryCategory {
  id: string;
  name: string;
  /** Sort order, ascending. */
  position: number;
  retired: boolean;
}

/** Where a document's expiry stands, worked out on the Dhaka day. */
export type LibraryExpiryStatus = "none" | "ok" | "soon" | "expired";

/** One stored file of a library document. The highest `version` is the current one. */
export interface LibraryVersion {
  /** Row id in `library_document_files`. */
  id: string;
  fileId: string;
  version: number;
  fileName: string;
  contentType: string;
  /** Bytes. */
  size: number;
  note: string | null;
  uploadedBy: PersonRef;
  uploadedAt: string;
}

/** A row of the library list. */
export interface LibraryDocumentSummary {
  id: string;
  title: string;
  category: { id: string; name: string };
  /** "solutions" (Company), "lab", or null for both. */
  entityScope: EntityId | null;
  counterparty: string | null;
  project: { id: string; name: string } | null;
  opportunity: { id: string; title: string } | null;
  /** "YYYY-MM-DD". */
  signedOn: string | null;
  /** "YYYY-MM-DD". */
  expiresOn: string | null;
  /** Whole days from today (Dhaka) to `expiresOn`; negative once expired; null without an expiry date. */
  daysToExpiry: number | null;
  /** "soon" is 0 to 30 days away. */
  expiryStatus: LibraryExpiryStatus;
  tags: string[];
  confidential: boolean;
  /** The current file, or null if none is stored yet. */
  current: LibraryVersion | null;
  versionCount: number;
  updatedAt: string;
  archivedAt: string | null;
}

export type LibraryHistoryAction = "created" | "edited" | "version_added" | "archived" | "restored";

export interface LibraryHistoryEntry {
  id: string;
  action: LibraryHistoryAction;
  /** Changed fields before and after (metadata edits), or details such as `{ version: 2 }`. */
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  by: PersonRef;
  at: string;
}

/** One document with its versions (newest first) and history (newest first). */
export interface LibraryDocument extends LibraryDocumentSummary {
  notes: string | null;
  versions: LibraryVersion[];
  history: LibraryHistoryEntry[];
  createdBy: PersonRef;
  createdAt: string;
  archivedBy: PersonRef | null;
}

/** Entity filter: "solutions" and "lab" also match documents for both; "both" matches only those. */
export type LibraryEntityFilter = EntityId | "both";

/** GET /v1/library query. */
export interface LibraryListQuery {
  /** Matches title, counterparty, notes and tags. */
  q?: string;
  category?: string;
  entity?: LibraryEntityFilter;
  project?: string;
  tag?: string;
  /** Documents expiring within this many days, already expired ones excluded. Only 30 is offered. */
  expiring?: 30;
  /** true lists only archived documents; default lists only active ones. */
  archived?: boolean;
  /** From the previous page's `nextCursor`. */
  cursor?: string;
}

/** 50 documents per page, ordered by `updatedAt` newest first. */
export interface LibraryPage {
  items: LibraryDocumentSummary[];
  nextCursor: string | null;
}

/** GET /v1/library/access: what the signed-in person may do. Drives the "Library" nav entry. */
export interface LibraryAccess {
  /** Admins and Superadmins always; a Member when at least one document is visible to them. */
  canView: boolean;
  /** Admins and Superadmins. */
  canManage: boolean;
}

/** Metadata shared by create and edit. */
export interface LibraryDocumentFields {
  title: string;
  categoryId: string;
  entityScope: EntityId | null;
  counterparty?: string | null;
  projectId?: string | null;
  opportunityId?: string | null;
  signedOn?: string | null;
  expiresOn?: string | null;
  tags?: string[];
  notes?: string | null;
  confidential?: boolean;
}

/** POST /v1/library body: the metadata plus a confirmed upload (`ownerModule` "library"). */
export interface CreateLibraryDocumentBody extends LibraryDocumentFields {
  fileId: string;
  /** Note on version 1. */
  versionNote?: string | null;
}

/** PATCH /v1/library/:id body: only the fields to change. */
export type UpdateLibraryDocumentBody = Partial<LibraryDocumentFields>;

/** POST /v1/library/:id/versions body. */
export interface AddLibraryVersionBody {
  fileId: string;
  note?: string | null;
}

/** POST /v1/library/categories body. */
export interface CreateLibraryCategoryBody {
  name: string;
}

/** PATCH /v1/library/categories/:id body: rename, move or retire (and bring back). */
export interface UpdateLibraryCategoryBody {
  name?: string;
  position?: number;
  retired?: boolean;
}

/** Client inputs: the client uploads the file first, then sends the body. */
export interface CreateLibraryDocumentInput extends LibraryDocumentFields {
  file: Blob;
  fileName: string;
  versionNote?: string | null;
}

export interface AddLibraryVersionInput {
  file: Blob;
  fileName: string;
  note?: string | null;
}
