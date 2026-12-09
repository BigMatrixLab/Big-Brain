import type { EntityId, PersonRef } from "./core";

// Types for the Document Hub (docs/01-product/feature-plan.md, "Document Hub").

/** Document types issued to a person. Admins and Superadmins can add more later, so pages treat this as data. */
export type DocumentTypeId =
  | "offer-letter"
  | "appointment-letter"
  | "experience-certificate"
  | "salary-certificate"
  | "employment-certificate"
  | "internship-certificate"
  | "noc"
  | "release-letter"
  | "payslip"
  | "probation-confirmation-letter"
  | "promotion-letter"
  | "salary-increment-letter"
  | "warning-letter"
  | "termination-letter"
  | "recommendation-letter"
  | "office-order"
  | "payment-voucher"
  | "money-receipt"
  | "purchase-requisition"
  | "cash-advance-requisition"
  | "advance-settlement"
  | "work-order"
  | "purchase-order"
  | "quotation"
  | "invoice"
  | "certificate-of-participation";

/** Draft until issued; issued documents are locked; revoked ones stay on record and show as Revoked on the verify page. */
export type DocumentStatus = "draft" | "issued" | "revoked";

/**
 * How a field is entered and shown. Money is integer poisha; dates are "YYYY-MM-DD" (Dhaka calendar day);
 * `number` is a plain number (a percentage, a count); `choice` is one of `options`; `items` is a JSON
 * list of line items (see `DocumentLineItem`).
 */
export type DocumentFieldKind = "text" | "longtext" | "date" | "money" | "month" | "number" | "choice" | "items";

/** One row of an `items` field: description, unit, quantity and unit price in poisha. Amount = round(quantity x price). */
export interface DocumentLineItem {
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
}

/**
 * Keys in `DocumentFields` that are not field ids. The issuer can edit every word on the page:
 * `t:<key>` holds their wording for one piece of template text, and `o:<option>` a page option
 * (`o:nsuSeal`, `o:vat`): 0 turns it off, missing or 1 keeps the default (on).
 */
export const DOCUMENT_TEXT_PREFIX = "t:";
export const DOCUMENT_OPTION_PREFIX = "o:";

export interface DocumentFieldDef {
  id: string;
  label: string;
  kind: DocumentFieldKind;
  required: boolean;
  /** One line of help under the field. */
  hint?: string;
  /** Filled from the person's profile or Finance records when the issuer picks a person. */
  prefilled?: boolean;
  /** For `choice`: the options, in order. */
  options?: string[];
}

/** Reference number departments: BMS/HR/2026/0142, BMS/FIN/..., ADM (orders, notices), PRC (procurement), SAL (sales). */
export type DocumentDepartment = "HR" | "FIN" | "ADM" | "PRC" | "SAL";

export interface DocumentType {
  id: DocumentTypeId;
  /** "Offer letter". */
  name: string;
  /** One sentence for the choice card. */
  description: string;
  /** Department part of the reference number: "HR" in BMS/HR/2026/0142. */
  department: DocumentDepartment;
  /**
   * `person`: issued to someone in Big Brain, who finds it under My documents.
   * `none`: not tied to a person (voucher, invoice, office order); `partyField` names who it is for.
   */
  subject: "person" | "none";
  /** For `subject: "none"`: the field that names the payee, client, vendor or audience. */
  partyField?: string;
  fields: DocumentFieldDef[];
  /** Entities that have a template for this type ("solutions/offer-letter"). */
  entityIds: EntityId[];
}

/** A field value: text and dates as strings, money as integer poisha. */
export type DocumentFieldValue = string | number;
export type DocumentFields = Record<string, DocumentFieldValue>;

/**
 * Who signs. A Superadmin chosen when the document is issued: their name, their designation (role name,
 * "CEO") and their uploaded signature image. Old documents and entities without a chosen signer have
 * only a name and title (no `userId`), and the template shows a signature line.
 */
export interface DocumentSignatory {
  /** The Superadmin who signs. Absent for the entity's default signatory. */
  userId?: string;
  name: string;
  title: string;
  /** Their uploaded signature (a file id, readable by every signed-in person). Absent or null when none. */
  signatureFileId?: string | null;
}

/** A Superadmin who can be picked as the signer when issuing: GET /v1/documents/signers. */
export interface DocumentSignerOption {
  userId: string;
  name: string;
  /** Their designation on the website: their role name ("CEO", "COO"). */
  title: string;
  signatureFileId: string | null;
  avatarUrl?: string;
}

/** A Superadmin's own signature: GET /v1/me/signature. */
export interface MySignature {
  /** Null when none is uploaded. */
  fileId: string | null;
}

export interface DocumentRecord {
  id: string;
  typeId: DocumentTypeId;
  /** "Salary certificate". */
  typeName: string;
  /** The type name, plus the month for payslips: "Experience certificate", "Payslip, October 2026". */
  title: string;
  /** "solutions/experience-certificate". Null while a draft has no entity yet. */
  templateId: string | null;
  /** Null only for drafts saved before the entity was chosen. */
  entityId: EntityId | null;
  /** Null only for drafts saved before the person was chosen. */
  person: PersonRef | null;
  fields: DocumentFields;
  /** "BMS/HR/2026/0142". Assigned on issue; null for drafts. */
  referenceNumber: string | null;
  status: DocumentStatus;
  /** UTC ISO timestamps. */
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  issuedBy: PersonRef | null;
  signatory: DocumentSignatory | null;
  revokedAt: string | null;
  revokedBy: PersonRef | null;
  revokedReason: string | null;
  /**
   * True when this read was written to the audit log (an Admin or Superadmin
   * opening someone else's document). Pages say so.
   */
  viewAudited?: boolean;
}

/** Kinds of files a person uploads to their own folder. */
export type UploadKind = "cv" | "nid" | "certificate" | "contract" | "other";

/** A file a person uploaded to their own document folder. Private to them and to Admins and Superadmins. */
export interface UploadedDocument {
  id: string;
  title: string;
  kind: UploadKind;
  fileName: string;
  /** Bytes. */
  size: number;
  mimeType: string;
  uploadedAt: string;
  owner: PersonRef;
  /** The stored file, when its bytes were uploaded. Download through `documents.uploadUrl(id)`. */
  fileId?: string;
  /**
   * Changes a Superadmin made to this file in the last 30 days that the owner has not dismissed
   * (My documents shows them as a notice). Only on the owner's own list.
   */
  changes?: FileChange[];
}

/** A Superadmin renamed or moved someone's own file. */
export interface FileChange {
  id: string;
  field: "title" | "category";
  /** Old and new title, or old and new category name ("Personal files › CVs"). */
  from: string;
  to: string;
  by: PersonRef;
  at: string;
}

export interface MyDocuments {
  /** Issued and revoked documents for me, newest first. Drafts never show here. */
  documents: DocumentRecord[];
  uploads: UploadedDocument[];
  /** Organisation files linked to projects I belong to (read only). Never confidential or archived ones. */
  projectFiles?: HubItem[];
}

export interface DocumentHubQuery {
  entity?: EntityId | "all";
  type?: DocumentTypeId;
  personId?: string;
  status?: DocumentStatus;
  /** Matches title, reference number, person name and party (payee, client, vendor). */
  q?: string;
}

export interface IssueDocumentInput {
  typeId: DocumentTypeId;
  entityId: EntityId;
  /** Required when the type's subject is `person`; null or left out for `none`. */
  personId?: string | null;
  fields: DocumentFields;
  /** Issue this draft instead of creating a new record. */
  draftId?: string;
  /** Answers this request: it is marked issued with this document, in the same write. */
  requestId?: string;
  /** The Superadmin who signs (from GET /v1/documents/signers). Left out: the entity's default signatory. */
  signatoryUserId?: string;
}

// ---------- Document requests ----------

/**
 * Letters and certificates a person can ask for from My documents. An Admin or Superadmin issues them from the
 * Document Hub, and the issued document then shows in the person's documents.
 */
export const REQUESTABLE_DOCUMENT_TYPES = [
  "salary-certificate",
  "employment-certificate",
  "experience-certificate",
  "noc",
  "payslip",
  "recommendation-letter",
  "internship-certificate",
  "release-letter",
] as const satisfies readonly DocumentTypeId[];
export type RequestableDocumentTypeId = (typeof REQUESTABLE_DOCUMENT_TYPES)[number];

/** Waiting for an Admin; issued (the document is in their documents); declined with a reason; or taken back. */
export type DocumentRequestStatus = "pending" | "issued" | "declined" | "withdrawn";

/** Someone asked for a letter or certificate. */
export interface DocumentRequest {
  id: string;
  typeId: DocumentTypeId;
  typeName: string;
  /** Who asked, and who it is for. */
  person: PersonRef;
  /** What it is for: "Home loan application, City Bank". Copied into the document's purpose when it has one. */
  purpose: string;
  /** Anything else: who to address it to, a date it is needed by, the pay month. */
  note: string | null;
  status: DocumentRequestStatus;
  requestedAt: string;
  /** When it was issued, declined or withdrawn. */
  decidedAt: string | null;
  /** Who issued or declined it. Null while waiting and when withdrawn. */
  decidedBy: PersonRef | null;
  /** Why it was declined. */
  declineReason: string | null;
  /** The issued document, once issued. */
  documentId: string | null;
  referenceNumber: string | null;
}

/** POST /v1/me/document-requests */
export interface DocumentRequestInput {
  typeId: RequestableDocumentTypeId;
  purpose: string;
  note?: string | null;
}

export interface SaveDraftInput {
  /** Updates this draft; leave out to create one. */
  id?: string;
  typeId: DocumentTypeId;
  entityId?: EntityId | null;
  personId?: string | null;
  fields: DocumentFields;
}

export interface DocumentPrefillInput {
  typeId: DocumentTypeId;
  entityId: EntityId;
  /** Left out for types not tied to a person: only the reference number and signatory come back. */
  personId?: string | null;
}

export interface DocumentPrefill {
  /** Values from the person's profile and Finance records. */
  fields: DocumentFields;
  /** The reference number the next issue would get. Another issue in between takes it. */
  nextReferenceNumber: string;
  signatory: DocumentSignatory;
}

export interface UploadDocumentInput {
  title: string;
  kind: UploadKind;
  fileName: string;
  size: number;
  mimeType: string;
  /** The file itself. Uploaded by the client, never sent in JSON. */
  file?: Blob;
}

/**
 * What the public verify page shows. Holder initials only, for privacy.
 * `valid` is true only for an issued document that has not been revoked.
 */
export interface DocumentVerification {
  referenceNumber: string;
  valid: boolean;
  status: "issued" | "revoked";
  typeName: string;
  entityId: EntityId;
  entityName: string;
  issuedAt: string;
  holderInitials: string;
  revokedAt: string | null;
}

// ---------- The organised Hub: categories, tags, organisation files (Phase 1) ----------

/** Where a Hub item comes from: an issued (or draft) letter, a file in a person's folder, or an organisation file. */
export type HubItemKind = "issued" | "upload" | "library";

/** Organisation files can belong to both entities. */
export type HubEntity = EntityId | "both";

/** One place a document is filed. One level of sub-categories: `parentId` points at a top-level category. */
export interface DocumentCategory {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  /** Retired categories keep their documents but take no new ones. */
  retired: boolean;
}

/** A linked project or funding call, as a list shows it. */
export interface HubLink {
  id: string;
  name: string;
}

/** A stored file of an organisation file (each upload is a new version) or of a person's file. */
export interface HubFile {
  id: string;
  fileName: string;
  size: number;
  mimeType: string;
  /** 1 for the first upload. Organisation files keep earlier versions. */
  version: number;
  uploadedAt: string;
  uploadedBy: PersonRef;
}

/** A row of the Hub, whatever its source. */
export interface HubItem {
  kind: HubItemKind;
  id: string;
  title: string;
  /** The category it is filed under. Issued letters and people's files fall back to a default one. */
  categoryId: string;
  entity: HubEntity | null;
  person: PersonRef | null;
  project: HubLink | null;
  opportunity: HubLink | null;
  /** The other organisation, for MoUs, NDAs and contracts. */
  counterparty: string | null;
  /** Dhaka days, "YYYY-MM-DD". */
  signedOn: string | null;
  expiresOn: string | null;
  tags: string[];
  notes: string | null;
  /** Organisation files only. Visible to Superadmins only. */
  confidential: boolean;
  archived: boolean;
  /** Issued letters only. */
  status: DocumentStatus | null;
  referenceNumber: string | null;
  typeId: DocumentTypeId | null;
  /** The latest file, for uploads and organisation files. */
  file: HubFile | null;
  /** When it was issued, uploaded or created. UTC ISO. */
  date: string;
  updatedAt: string;
  /** A confidential organisation file with a deletion waiting for a second Superadmin. Superadmins only. */
  deletion?: LibraryDeletionRequest | null;
}

/**
 * A Superadmin's request to delete a confidential organisation file. It is deleted only when a different
 * Superadmin approves it; everyone else with that level is told when it is asked.
 */
export interface LibraryDeletionRequest {
  id: string;
  /** The file it is about. */
  itemId: string;
  itemTitle: string;
  requestedBy: PersonRef;
  /** UTC ISO. */
  requestedAt: string;
}

/**
 * What deleting an organisation file did: `deleted` for an ordinary file, `requested` for a confidential one
 * (nothing is deleted yet; a second Superadmin has to approve).
 */
export type LibraryDeleteResult = { status: "deleted" } | { status: "requested"; request: LibraryDeletionRequest };

/** An organisation file with every version of its files, newest first. */
export interface LibraryItem extends HubItem {
  kind: "library";
  files: HubFile[];
}

export type HubView = "all" | "drafts" | "expiring" | "confidential" | "archived";

export interface HubItemsQuery {
  view?: HubView;
  categoryId?: string;
  entity?: EntityId | "all";
  personId?: string;
  projectId?: string;
  tag?: string;
  kind?: HubItemKind;
  status?: DocumentStatus;
  /** Title, reference, person, counterparty, tag and file name. */
  q?: string;
  sort?: "newest" | "oldest" | "title" | "expiry";
  /** From the previous page's `nextCursor`. */
  cursor?: string | null;
  /** Default 30, at most 100. */
  limit?: number;
}

export interface HubItemsPage {
  items: HubItem[];
  nextCursor: string | null;
  /** Matches across every page. */
  total: number;
}

/** Counts for the Hub's left rail. Confidential is 0 (and hidden) for Admins. */
export interface HubCounts {
  all: number;
  drafts: number;
  expiring: number;
  confidential: number;
  archived: number;
  /** Live (not archived) items per category, sub-categories counted on their own. */
  categories: Record<string, number>;
  /** People with at least one document, by name. */
  people: Array<{ person: PersonRef; count: number }>;
  tags: Array<{ tag: string; count: number }>;
}

/** Fields that can change on any Hub item. Which ones apply depends on the kind and the viewer (docs/07-api, Document Hub). */
export interface HubItemPatch {
  title?: string;
  categoryId?: string;
  entity?: HubEntity | null;
  personId?: string | null;
  projectId?: string | null;
  opportunityId?: string | null;
  counterparty?: string | null;
  signedOn?: string | null;
  expiresOn?: string | null;
  notes?: string | null;
  tags?: string[];
  confidential?: boolean;
  archived?: boolean;
}

export interface HubItemRef {
  kind: HubItemKind;
  id: string;
}

export interface HubBulkInput {
  items: HubItemRef[];
  categoryId?: string;
  addTags?: string[];
  removeTags?: string[];
  archived?: boolean;
}

export interface HubBulkResult {
  updated: number;
  /** Items the viewer may not change this way (another person's file without Superadmin, an issued letter's archive). */
  skipped: number;
}

/** A new organisation file. The files are added one by one with `addLibraryFile`. */
export interface LibraryItemInput {
  title: string;
  categoryId: string;
  entity: HubEntity;
  personId?: string | null;
  projectId?: string | null;
  opportunityId?: string | null;
  counterparty?: string | null;
  signedOn?: string | null;
  expiresOn?: string | null;
  notes?: string | null;
  tags?: string[];
  /** Superadmin only. */
  confidential?: boolean;
}

export interface FileInput {
  fileName: string;
  size: number;
  mimeType: string;
  /** Uploaded by the client, never sent in JSON. */
  file?: Blob;
}

/** An Admin or Superadmin adds a file to someone's folder. */
export interface PersonFileInput extends FileInput {
  personId: string;
  title: string;
  kind: UploadKind;
  categoryId?: string;
  entity?: EntityId | null;
  projectId?: string | null;
  expiresOn?: string | null;
  notes?: string | null;
  tags?: string[];
}

export interface CategoryInput {
  name: string;
  parentId?: string | null;
}

export interface CategoryPatch {
  name?: string;
  position?: number;
  retired?: boolean;
}

/** Categories every Hub starts with. Issued letters and people's files are filed under these by default. */
export const DEFAULT_CATEGORY_IDS = {
  hrLetters: "cat_hr_letters",
  payroll: "cat_payroll",
  personal: "cat_personal",
  contracts: "cat_contracts",
  mous: "cat_mous",
  funding: "cat_funding",
  invoices: "cat_invoices",
  finance: "cat_finance",
  procurement: "cat_procurement",
  sales: "cat_sales",
  administration: "cat_administration",
  other: "cat_other",
} as const;

// ---------- Phase 2: history and project files; Phase 3: storage and export ----------

/** One line of a Hub item's history: "Tanvir Hasan moved it to Funding". Newest first. */
export interface HubHistoryEntry {
  id: string;
  at: string;
  actor: PersonRef | null;
  text: string;
}

/** Storage used by one module's files. */
export interface StorageModuleUsage {
  /** Owner module: "chat", "library_file", "person_file". */
  module: string;
  /** "Chat", "Organisation files". */
  label: string;
  bytes: number;
  files: number;
}

/** The storage meter (Superadmin): every stored file against the free 10 GB. */
export interface StorageUsage {
  usedBytes: number;
  limitBytes: number;
  /** A banner shows and Superadmins are told once this is passed. */
  warnBytes: number;
  files: number;
  modules: StorageModuleUsage[];
}

/** One stored file, for the file list and the export (Superadmin). */
export interface StoredFile {
  id: string;
  name: string;
  module: string;
  moduleLabel: string;
  entity: string | null;
  project: string | null;
  owner: string | null;
  uploadedAt: string;
  size: number;
  sha256: string | null;
  storageKey: string;
  /** Readable folder path for the export: "Lab/Funding/ICT Division grant award letter.pdf". */
  path: string;
}

// ---------- Explorer ----------
// A person's own folders over the documents they can see. Folders only file things: nothing is copied or moved.

/** One of the owner's folders. `itemCount` counts the documents directly inside it. */
export interface ExplorerFolder {
  id: string;
  parentId: string | null;
  name: string;
  itemCount: number;
  folderCount: number;
}

/** A document in a folder. `item` is null (and `locked` true) when the viewer could not open it themselves. */
export interface ExplorerFile {
  kind: HubItemKind;
  id: string;
  locked: boolean;
  item: HubItem | null;
}

/** One folder level of someone's explorer. `folderId` null is the top level, which also holds the unfiled documents. */
export interface ExplorerView {
  owner: PersonRef;
  /** True when this is somebody else's explorer. */
  readOnly: boolean;
  /** Every folder of the owner, for the tree. */
  folders: ExplorerFolder[];
  folderId: string | null;
  files: ExplorerFile[];
  /** Documents in this folder, which may be more than `files` holds. */
  total: number;
}

/** Someone who shared their explorer with you. */
export interface ExplorerShareOwner {
  person: PersonRef;
  sharedAt: string;
}

/** Someone you share your explorer with. */
export interface ExplorerShare {
  person: PersonRef;
  sharedAt: string;
}

/** Who you may share with, and who you already do. */
export interface ExplorerShares {
  shares: ExplorerShare[];
  /** Active people at your level or above (not you). */
  candidates: PersonRef[];
}

/** Body of PUT /v1/explorer/shares. */
export interface ExplorerSharesInput {
  userIds: string[];
}

/** Body of POST /v1/explorer/folders. */
export interface CreateExplorerFolderInput {
  name: string;
  parentId?: string | null;
}

/** Body of PATCH /v1/explorer/folders/:id. `parentId: null` moves it to the top level. */
export interface ExplorerFolderPatch {
  name?: string;
  parentId?: string | null;
}

/** Body of POST /v1/explorer/place. `folderId: null` takes the documents out of their folders. */
export interface ExplorerPlaceInput {
  items: HubItemRef[];
  folderId: string | null;
}
