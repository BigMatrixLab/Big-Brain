import type {
  CreateExplorerFolderInput,
  ExplorerFolder,
  ExplorerFolderPatch,
  ExplorerPlaceInput,
  ExplorerShareOwner,
  ExplorerShares,
  ExplorerView,
  CategoryInput,
  CategoryPatch,
  DocumentCategory,
  DocumentFields,
  FileInput,
  HubBulkInput,
  HubBulkResult,
  HubCounts,
  HubHistoryEntry,
  HubItem,
  HubItemKind,
  LibraryDeleteResult,
  LibraryDeletionRequest,
  HubItemPatch,
  HubItemRef,
  HubItemsPage,
  HubItemsQuery,
  LibraryItem,
  LibraryItemInput,
  PersonFileInput,
  StorageUsage,
  StoredFile,
  DocumentHubQuery,
  DocumentPrefill,
  DocumentPrefillInput,
  DocumentRecord,
  DocumentRequest,
  DocumentRequestInput,
  DocumentSignatory,
  DocumentSignerOption,
  DocumentType,
  DocumentTypeId,
  DocumentVerification,
  EntityId,
  IssueDocumentInput,
  MyDocuments,
  Person,
  PersonRef,
  SaveDraftInput,
  UploadDocumentInput,
  UploadedDocument,
} from "@big-brain/types";
import { dhakaDayKey, lineItemsProblem, serializeLineItems } from "@big-brain/shared";
import { DOCUMENT_OPTION_PREFIX, DOCUMENT_TEXT_PREFIX } from "@big-brain/types";
import { ApiError } from "../errors";
import { fileUrlQuery, type FileUrlOptions } from "../files";
import type { Http } from "../http";
import { qs } from "../http";
import { blobUrl, rememberBlob } from "../mock/blobs";
import { entities, people, personRef } from "../mock/fixtures";
import {
  hasLevel,
  invalid,
  mockList,
  mockRead,
  mockWrite,
  newId,
  notFound,
  nowIso,
  requireLevel,
  viewer,
} from "../mock/transport";
import { mockChangesFor, mockHubMethods, mockProjectFilesFor, mockUploadArchived, resetMockHub } from "./documents-hub-mock";
import { mockSignatory, mockSigners } from "./documents-signers";
import { answerMockRequest, mockRequestMethods, resetMockDocumentRequests } from "./documents-requests-mock";

export interface DocumentsApi {
  /** My issued (and revoked) documents and my uploads. Never drafts. */
  mine(): Promise<MyDocuments>;
  /** Every document, newest first. Admin and Superadmin. */
  hub(query?: DocumentHubQuery): Promise<DocumentRecord[]>;
  /**
   * One document. Members may open only their own issued documents.
   * An Admin or Superadmin opening someone else's is written to the audit log.
   */
  get(id: string): Promise<DocumentRecord>;
  /** Document types with their fields and which entity templates exist. */
  types(): Promise<DocumentType[]>;
  /**
   * Field values from the person's profile and Finance records, the next reference number and the signatory.
   * Types not tied to a person need no person and get empty fields. Admin and Superadmin.
   */
  prefill(input: DocumentPrefillInput): Promise<DocumentPrefill>;
  /** Issues a document: assigns the next reference number for the entity and year, and locks it. Admin and Superadmin. */
  issue(input: IssueDocumentInput): Promise<DocumentRecord>;
  /** Superadmins who can sign, with their uploaded signature. Admin and Superadmin. */
  signers(): Promise<DocumentSignerOption[]>;
  /** Creates or updates a draft. Admin and Superadmin. */
  saveDraft(input: SaveDraftInput): Promise<DocumentRecord>;
  /** Moves a draft out of the Hub. Nothing is hard-deleted; `restoreDraft` brings it back. */
  discardDraft(id: string): Promise<void>;
  restoreDraft(id: string): Promise<DocumentRecord>;
  /** Revokes an issued document. Cannot be undone; the verify page then shows it as revoked. */
  revoke(id: string, reason: string): Promise<DocumentRecord>;
  /** Adds a file to my own folder (CV, NID scan, signed contract). Private. */
  upload(input: UploadDocumentInput): Promise<UploadedDocument>;
  /** A short-lived download link for an uploaded file: the owner's, or an Admin's (audited). */
  uploadFileUrl(uploadId: string, options?: FileUrlOptions): Promise<string>;
  /** Public. Null when no document has this reference number. */
  verify(referenceNumber: string): Promise<DocumentVerification | null>;

  // ---------- Asking for a letter or certificate ----------
  /** My requests, newest first: waiting, issued, declined and withdrawn. */
  myRequests(): Promise<DocumentRequest[]>;
  /** Asks the Admins and Superadmins for a letter or certificate (REQUESTABLE_DOCUMENT_TYPES). They are told. */
  requestDocument(input: DocumentRequestInput): Promise<DocumentRequest>;
  /** Takes back my own request while it waits. */
  withdrawRequest(id: string): Promise<DocumentRequest>;
  /** Admin and Superadmin: every request (waiting ones oldest first with status "pending"). Issue one with `issue({ requestId })`. */
  requests(query?: { status?: "pending" }): Promise<DocumentRequest[]>;
  /** Admin and Superadmin, not your own: declines with a reason, which the person is told. */
  declineRequest(id: string, reason: string): Promise<DocumentRequest>;

  // ---------- The organised Hub (Admin and Superadmin) ----------
  /** Every category in order, retired ones included. */
  categories(): Promise<DocumentCategory[]>;
  createCategory(input: CategoryInput): Promise<DocumentCategory>;
  updateCategory(id: string, patch: CategoryPatch): Promise<DocumentCategory>;
  /** One page of issued letters, people's files and organisation files. Confidential ones for Superadmins only. */
  hubItems(query?: HubItemsQuery): Promise<HubItemsPage>;
  /** Counts for the Hub's left rail, for the entity filter. */
  hubCounts(entity?: HubItemsQuery["entity"]): Promise<HubCounts>;
  /** One item. Organisation files come with every version of their files. */
  hubItem(kind: HubItemKind, id: string): Promise<HubItem | LibraryItem>;
  /** Files or edits an item. Renaming or moving someone's own file needs a Superadmin and tells them. */
  updateHubItem(ref: HubItemRef, patch: HubItemPatch): Promise<HubItem>;
  /** Moves, tags or archives many items; ones the viewer may not change that way are skipped. */
  bulkHub(input: HubBulkInput): Promise<HubBulkResult>;
  createLibraryItem(input: LibraryItemInput): Promise<LibraryItem>;
  /** Adds a file to an organisation file; an earlier file stays as an older version. */
  addLibraryFile(itemId: string, file: FileInput): Promise<LibraryItem>;
  /** A short-lived download link for one file of an organisation file. */
  libraryFileUrl(fileId: string, options?: FileUrlOptions): Promise<string>;
  /** Adds a file to someone's folder. */
  addPersonFile(input: PersonFileInput): Promise<HubItem>;
  /** The owner hides the notice about a Superadmin's change to their file. */
  dismissFileChanges(uploadId: string): Promise<void>;
  /** What happened to an item, newest first. */
  hubHistory(kind: HubItemKind, id: string): Promise<HubHistoryEntry[]>;
  /**
   * Superadmin: deletes an organisation file. An ordinary file is deleted at once. A confidential one never is by one
   * person: this asks the other Superadmins, and it is deleted when a different one approves (`approveDeletion`).
   */
  deleteLibraryItem(id: string): Promise<LibraryDeleteResult>;
  /** Superadmin: deletions of confidential files waiting for approval, oldest first. */
  deletionRequests(): Promise<LibraryDeletionRequest[]>;
  /** Superadmin, not the one who asked: approves, and the file is deleted. */
  approveDeletion(requestId: string): Promise<void>;
  /** Superadmin, not the one who asked: keeps the file, with an optional reason sent back. */
  declineDeletion(requestId: string, note?: string): Promise<void>;
  /** The Superadmin who asked takes the request back. */
  withdrawDeletion(requestId: string): Promise<void>;

  // ---------- Explorer: your own folders over the documents you can see ----------
  /** One folder level of an explorer, with the folder tree. Omit owner for your own; another person's must be shared with you. Omit older for the top level. */
  explorer(query?: { owner?: string; folder?: string | null }): Promise<ExplorerView>;
  /** People who shared their explorer with you. */
  explorerSharedWithMe(): Promise<ExplorerShareOwner[]>;
  /** Who you share your explorer with, and who you could add (people at your level or above). */
  explorerShares(): Promise<ExplorerShares>;
  /** Sets everyone you share with (read-only). Only people at your level or above. */
  setExplorerShares(userIds: string[]): Promise<ExplorerShares>;
  createExplorerFolder(input: CreateExplorerFolderInput): Promise<ExplorerFolder>;
  updateExplorerFolder(id: string, patch: ExplorerFolderPatch): Promise<ExplorerFolder>;
  /** Deletes a folder and the folders in it. No document is deleted: they return to the top level. */
  deleteExplorerFolder(id: string): Promise<{ folders: number; documents: number }>;
  /** Files documents into a folder, or back to the top level with olderId: null. */
  placeInExplorer(input: ExplorerPlaceInput): Promise<{ moved: number }>;

  // ---------- Storage meter and export (Superadmin) ----------
  storage(): Promise<StorageUsage>;
  /** Every stored file with its export path. Audited. */
  storedFiles(): Promise<StoredFile[]>;
  /** Records the start of an export in the audit log. */
  startExport(count: number): Promise<void>;
  /** A short-lived download link for any stored file, for the export. */
  storedFileUrl(fileId: string, options?: FileUrlOptions): Promise<string>;
}

// ---------- Mock data ----------

const ENTITY_PREFIX: Record<EntityId, string> = { solutions: "BMS", lab: "BML" };

export const SIGNATORIES: Record<EntityId, DocumentSignatory> = {
  solutions: { name: "Tanvir Hasan", title: "Chief Operating Officer" },
  lab: { name: "Dr Monir Uddin", title: "Chief Executive Officer" },
};

const BOTH: EntityId[] = ["solutions", "lab"];
const SOLUTIONS_ONLY: EntityId[] = ["solutions"];
const LAB_ONLY: EntityId[] = ["lab"];

const position = { id: "position", label: "Position", kind: "text", required: true, prefilled: true } as const;
const joiningDate = { id: "joiningDate", label: "Joining date", kind: "date", required: true, prefilled: true } as const;
const monthlySalary = { id: "monthlySalary", label: "Monthly gross salary", kind: "money", required: true, prefilled: true } as const;
const PAYMENT_MODES = ["Cash", "Cheque", "Bank transfer"];
const paymentMode = { id: "paymentMode", label: "Payment mode", kind: "choice", required: true, options: PAYMENT_MODES } as const;
const paymentRef = { id: "paymentRef", label: "Cheque or transfer reference", kind: "text", required: false, hint: "For example: City Bank cheque no. 0041 7723" } as const;
const items = (label = "Items") => ({ id: "items", label, kind: "items", required: true, hint: "Add a row for each item." }) as const;
const signer = (id: string, label: string) => ({ id, label, kind: "text", required: false, hint: "Name and job title. Leave blank to sign by hand." }) as const;
const vatRate = { id: "vatRate", label: "VAT rate (%)", kind: "number", required: false, hint: "Used when VAT is turned on. Usually 15." } as const;

/**
 * Document types. HR letters and requisitions are issued to a person; vouchers, receipts, orders,
 * quotations, invoices, office orders and participation certificates are not (`subject: "none"`).
 */
export const DOCUMENT_TYPES: DocumentType[] = [
  {
    id: "offer-letter",
    name: "Offer letter",
    description: "Offers a position with salary and start date, before the person joins.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      { id: "startDate", label: "Start date", kind: "date", required: true },
      { id: "monthlySalary", label: "Monthly gross salary", kind: "money", required: true, prefilled: true },
      { id: "probation", label: "Probation period", kind: "text", required: true, hint: "For example: 3 months" },
      { id: "reportingTo", label: "Reports to", kind: "text", required: true },
      { id: "offerValidUntil", label: "Accept by", kind: "date", required: true, hint: "The offer lapses after this date." },
    ],
  },
  {
    id: "appointment-letter",
    name: "Appointment letter",
    description: "Confirms the appointment, salary and terms on the first day.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      joiningDate,
      { id: "monthlySalary", label: "Monthly gross salary", kind: "money", required: true, prefilled: true },
      { id: "workLocation", label: "Place of work", kind: "text", required: true },
      { id: "probationEnds", label: "Probation ends", kind: "date", required: false },
    ],
  },
  {
    id: "experience-certificate",
    name: "Experience certificate",
    description: "States the role and dates of someone who has worked here.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      joiningDate,
      { id: "lastWorkingDay", label: "Last working day", kind: "date", required: true },
      { id: "responsibilities", label: "Main responsibilities", kind: "longtext", required: true, hint: "One or two sentences." },
    ],
  },
  {
    id: "salary-certificate",
    name: "Salary certificate",
    description: "Confirms current salary, usually for a bank or visa application.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      joiningDate,
      { id: "monthlySalary", label: "Monthly gross salary", kind: "money", required: true, prefilled: true },
      { id: "purpose", label: "Purpose", kind: "text", required: true, hint: "For example: Home loan application, City Bank" },
    ],
  },
  {
    id: "employment-certificate",
    name: "Employment certificate",
    description: "Confirms that the person currently works here.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [position, joiningDate, { id: "purpose", label: "Purpose", kind: "text", required: false }],
  },
  {
    id: "internship-certificate",
    name: "Internship certificate",
    description: "Records an internship with its dates and the work done.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      { ...position, label: "Internship role" },
      { id: "internshipStart", label: "Internship start", kind: "date", required: true },
      { id: "internshipEnd", label: "Internship end", kind: "date", required: true },
      { id: "projectSummary", label: "Work done", kind: "longtext", required: true, hint: "One or two sentences." },
    ],
  },
  {
    id: "noc",
    name: "No-objection letter",
    description: "States there is no objection to travel, study or another purpose.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      { id: "purpose", label: "Purpose", kind: "longtext", required: true, hint: "What the person is doing and where." },
      { id: "fromDate", label: "From", kind: "date", required: false },
      { id: "toDate", label: "To", kind: "date", required: false },
    ],
  },
  {
    id: "release-letter",
    name: "Release letter",
    description: "Confirms release from duties after a resignation is accepted.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      joiningDate,
      { id: "releaseDate", label: "Release date", kind: "date", required: true },
      { id: "note", label: "Note", kind: "longtext", required: false },
    ],
  },
  {
    id: "payslip",
    name: "Payslip",
    description: "Monthly pay with earnings and deductions.",
    department: "FIN",
    subject: "person",
    entityIds: BOTH,
    fields: [
      { id: "payMonth", label: "Pay month", kind: "month", required: true },
      position,
      { id: "basic", label: "Basic salary", kind: "money", required: true, prefilled: true },
      { id: "houseRent", label: "House rent allowance", kind: "money", required: true, prefilled: true },
      { id: "medical", label: "Medical allowance", kind: "money", required: true, prefilled: true },
      { id: "deductions", label: "Deductions", kind: "money", required: true, hint: "Tax and advances. Enter 0 for none." },
    ],
  },
  // ---------- HR ----------
  {
    id: "probation-confirmation-letter",
    name: "Probation confirmation letter",
    description: "Confirms employment after the probation period ends.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      joiningDate,
      { id: "probationEnded", label: "Probation ended", kind: "date", required: true },
      { id: "confirmedFrom", label: "Confirmed from", kind: "date", required: true },
      monthlySalary,
      { id: "appointmentRef", label: "Appointment letter reference", kind: "text", required: false, hint: "For example: BMS/HR/2026/0101" },
    ],
  },
  {
    id: "promotion-letter",
    name: "Promotion letter",
    description: "Promotes someone to a new position, with the new salary.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      { ...position, label: "Current position" },
      { id: "newPosition", label: "New position", kind: "text", required: true },
      { id: "effectiveFrom", label: "Effective from", kind: "date", required: true },
      { ...monthlySalary, label: "Current monthly gross salary" },
      { id: "newMonthlySalary", label: "New monthly gross salary", kind: "money", required: true },
      { id: "reportingTo", label: "Reports to", kind: "text", required: false },
      { id: "reason", label: "What the promotion recognises", kind: "longtext", required: true, hint: "One sentence about their work." },
    ],
  },
  {
    id: "salary-increment-letter",
    name: "Salary increment letter",
    description: "Raises the monthly salary from a date, showing the increment.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      { ...monthlySalary, label: "Current monthly gross salary" },
      { id: "newMonthlySalary", label: "New monthly gross salary", kind: "money", required: true },
      { id: "effectiveFrom", label: "Effective from", kind: "date", required: true },
    ],
  },
  {
    id: "warning-letter",
    name: "Warning letter",
    description: "A written warning about conduct or performance, signed as received.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      { id: "subject", label: "Subject", kind: "text", required: true, hint: "For example: Late weekly Log Book entries" },
      { id: "facts", label: "What happened", kind: "longtext", required: true, hint: "Dates and facts, without opinion." },
      { id: "earlierNotice", label: "Earlier notice", kind: "text", required: false },
      { id: "expectation", label: "What we expect", kind: "text", required: true },
    ],
  },
  {
    id: "termination-letter",
    name: "Termination letter",
    description: "Ends employment from a date, with notice and settlement terms.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      joiningDate,
      { id: "lastWorkingDay", label: "Last working day", kind: "date", required: true },
      { id: "reason", label: "Reason", kind: "longtext", required: true, hint: "The warnings or events the decision follows." },
      { id: "notice", label: "Notice", kind: "text", required: true, hint: "For example: One month's gross salary in lieu of notice" },
      { id: "settlement", label: "Final settlement", kind: "text", required: false },
      { id: "returnItems", label: "To return by the last working day", kind: "text", required: false },
    ],
  },
  {
    id: "recommendation-letter",
    name: "Recommendation letter",
    description: "Recommends someone for a job or study, in our own words.",
    department: "HR",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      joiningDate,
      { id: "lastWorkingDay", label: "Last working day", kind: "date", required: false, hint: "Leave blank if they still work here." },
      { id: "about", label: "About their work", kind: "longtext", required: true, hint: "Two or three sentences." },
      { id: "recommendedFor", label: "Recommended for", kind: "text", required: true, hint: "For example: a software engineering role" },
    ],
  },
  // ---------- Administration ----------
  {
    id: "office-order",
    name: "Office order",
    description: "An order or notice to staff, such as a closure or a new rule.",
    department: "ADM",
    subject: "none",
    partyField: "addressedTo",
    entityIds: BOTH,
    fields: [
      { id: "addressedTo", label: "To", kind: "text", required: true, hint: "For example: All staff, Big-Matrix Solutions Ltd." },
      { id: "subject", label: "Subject", kind: "text", required: true },
      { id: "body", label: "Order", kind: "longtext", required: true },
      { id: "effectiveFrom", label: "Effective from", kind: "date", required: false },
    ],
  },
  // ---------- Finance ----------
  {
    id: "payment-voucher",
    name: "Payment voucher",
    description: "Records a payment made, with items, payment mode and approvals.",
    department: "FIN",
    subject: "none",
    partyField: "payee",
    entityIds: BOTH,
    fields: [
      { id: "payee", label: "Pay to", kind: "text", required: true },
      { id: "accountHead", label: "Head of account", kind: "text", required: true, hint: "For example: Equipment" },
      { id: "fund", label: "Fund", kind: "text", required: false },
      { id: "project", label: "Project", kind: "text", required: false },
      { id: "against", label: "Against", kind: "text", required: false, hint: "For example: Purchase requisition BMS/PRC/2026/0029" },
      items(),
      paymentMode,
      paymentRef,
      signer("preparedBy", "Prepared by"),
      signer("checkedBy", "Checked by"),
      signer("approvedBy", "Approved by"),
    ],
  },
  {
    id: "money-receipt",
    name: "Money receipt",
    description: "Acknowledges money received from a client or another party.",
    department: "FIN",
    subject: "none",
    partyField: "receivedFrom",
    entityIds: BOTH,
    fields: [
      { id: "receivedFrom", label: "Received from", kind: "text", required: true },
      { id: "amount", label: "Amount", kind: "money", required: true },
      { id: "against", label: "Against", kind: "text", required: true, hint: "For example: Invoice BMS/SAL/2026/0042" },
      { id: "receivedOn", label: "Date received", kind: "date", required: true },
      paymentMode,
      paymentRef,
      signer("receivedBy", "Received by"),
    ],
  },
  {
    id: "purchase-requisition",
    name: "Purchase requisition",
    description: "Asks for approval to buy items, with estimated prices and purpose.",
    department: "PRC",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      { id: "department", label: "Department and project", kind: "text", required: true },
      { id: "fund", label: "Budget head and fund", kind: "text", required: false },
      { id: "requiredBy", label: "Required by", kind: "date", required: true },
      items(),
      { id: "purpose", label: "Purpose", kind: "longtext", required: true },
      signer("recommendedBy", "Recommended by"),
      signer("approvedBy", "Approved by"),
    ],
  },
  {
    id: "cash-advance-requisition",
    name: "Cash advance requisition",
    description: "Asks for a cash advance for travel or field work, settled later.",
    department: "FIN",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      { id: "project", label: "Project", kind: "text", required: false },
      { id: "fund", label: "Budget head and fund", kind: "text", required: false },
      { id: "settleBy", label: "Settle by", kind: "date", required: true },
      { id: "purpose", label: "Purpose", kind: "longtext", required: true },
      items("Estimated costs"),
      signer("checkedBy", "Checked by"),
      signer("approvedBy", "Approved by"),
    ],
  },
  {
    id: "advance-settlement",
    name: "Advance settlement",
    description: "Settles a cash advance against what was spent, with the balance.",
    department: "FIN",
    subject: "person",
    entityIds: BOTH,
    fields: [
      position,
      { id: "advanceRef", label: "Advance reference", kind: "text", required: true },
      { id: "advanceTaken", label: "Advance taken", kind: "money", required: true },
      { id: "receipts", label: "Receipts attached", kind: "number", required: false },
      items("Spent"),
      signer("checkedBy", "Checked by"),
      signer("approvedBy", "Approved by"),
    ],
  },
  {
    id: "work-order",
    name: "Work order",
    description: "Orders services from a vendor at agreed prices and terms.",
    department: "PRC",
    subject: "none",
    partyField: "vendor",
    entityIds: SOLUTIONS_ONLY,
    fields: [
      { id: "vendor", label: "Vendor", kind: "text", required: true },
      { id: "vendorContact", label: "Vendor contact", kind: "text", required: false },
      items(),
      { id: "workAt", label: "Work at", kind: "text", required: false },
      { id: "completeBy", label: "Complete by", kind: "date", required: true },
      { id: "paymentTerms", label: "Payment", kind: "text", required: true, hint: "For example: Within 30 days of completion, against invoice" },
      { id: "warranty", label: "Warranty", kind: "text", required: false },
      signer("approvedBy", "Approved by"),
    ],
  },
  {
    id: "purchase-order",
    name: "Purchase order",
    description: "Orders goods from a vendor at agreed prices and terms.",
    department: "PRC",
    subject: "none",
    partyField: "vendor",
    entityIds: LAB_ONLY,
    fields: [
      { id: "vendor", label: "Vendor", kind: "text", required: true },
      { id: "vendorContact", label: "Vendor contact", kind: "text", required: false },
      items(),
      { id: "deliverTo", label: "Deliver to", kind: "text", required: false },
      { id: "deliverBy", label: "Deliver by", kind: "date", required: true },
      { id: "paymentTerms", label: "Payment", kind: "text", required: true, hint: "For example: By bank transfer within 7 days of delivery" },
      { id: "warranty", label: "Warranty", kind: "text", required: false },
      signer("approvedBy", "Approved by"),
    ],
  },
  // ---------- Sales ----------
  {
    id: "quotation",
    name: "Quotation",
    description: "Prices work or goods for a client, valid until a date. VAT is optional.",
    department: "SAL",
    subject: "none",
    partyField: "clientName",
    entityIds: BOTH,
    fields: [
      { id: "clientName", label: "Client", kind: "text", required: true },
      { id: "clientAddress", label: "Client address", kind: "text", required: false },
      { id: "attention", label: "Attention", kind: "text", required: false, hint: "Name and job title" },
      { id: "validUntil", label: "Valid until", kind: "date", required: true },
      { id: "subject", label: "Subject", kind: "text", required: true },
      items(),
      vatRate,
      { id: "paymentTerms", label: "Payment terms", kind: "text", required: false },
      signer("preparedBy", "Prepared by"),
    ],
  },
  {
    id: "invoice",
    name: "Invoice",
    description: "Bills a client for work or goods, with bank details. VAT is optional.",
    department: "SAL",
    subject: "none",
    partyField: "clientName",
    entityIds: BOTH,
    fields: [
      { id: "clientName", label: "Bill to", kind: "text", required: true },
      { id: "clientAddress", label: "Client address", kind: "text", required: false },
      { id: "attention", label: "Attention", kind: "text", required: false, hint: "Name and job title" },
      { id: "clientOrderRef", label: "Client's order", kind: "text", required: false },
      { id: "dueDate", label: "Due date", kind: "date", required: true },
      { id: "subject", label: "Subject", kind: "text", required: true },
      items(),
      vatRate,
      { id: "bankName", label: "Bank and branch", kind: "text", required: false },
      { id: "accountNumber", label: "Account number", kind: "text", required: false },
      { id: "routingNumber", label: "Routing number", kind: "text", required: false },
    ],
  },
  // ---------- Lab ----------
  {
    id: "certificate-of-participation",
    name: "Certificate of participation",
    description: "Certifies that someone took part in a lab workshop or event.",
    department: "ADM",
    subject: "none",
    partyField: "participantName",
    entityIds: LAB_ONLY,
    fields: [
      { id: "participantName", label: "Participant", kind: "text", required: true },
      { id: "participantDetail", label: "Department and institution", kind: "text", required: false },
      { id: "eventName", label: "Workshop or event", kind: "text", required: true },
      { id: "startDate", label: "From", kind: "date", required: true },
      { id: "endDate", label: "To", kind: "date", required: false },
      { id: "venue", label: "Venue", kind: "text", required: false },
      { id: "summary", label: "What it covered", kind: "longtext", required: false },
      signer("leadName", "Workshop lead"),
    ],
  },
];

/** Monthly gross salary in poisha, standing in for Finance records. */
const SALARY_POISHA: Record<string, number> = {
  usr_tanvir: 2_40_000_00,
  usr_monir: 3_00_000_00,
  usr_farhan: 1_45_000_00,
  usr_rafi: 1_20_000_00,
  usr_sadia: 85_000_00,
  usr_ayesha: 95_000_00,
  usr_tahmina: 92_000_00,
  usr_nadia: 55_000_00,
  usr_misbah: 75_000_00,
  usr_imran: 60_000_00,
  usr_karim: 65_000_00,
  usr_ruma: 45_000_00,
  usr_jamal: 70_000_00,
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-10" -> "October 2026". */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-");
  const name = MONTHS[Number(m) - 1];
  return name && year ? `${name} ${year}` : month;
}

function typeById(id: DocumentTypeId): DocumentType {
  return DOCUMENT_TYPES.find((t) => t.id === id) ?? invalid("Choose a document type from the list.");
}

/**
 * Who a document not tied to a person is for: the value of its `partyField` (payee, client, vendor,
 * audience), trimmed. Null for person types and when the field is empty.
 */
export function documentParty(type: Pick<DocumentType, "subject" | "partyField">, fields: DocumentFields): string | null {
  if (type.subject !== "none" || !type.partyField) return null;
  const value = fields[type.partyField];
  if (typeof value !== "string") return null;
  const party = value.trim().replace(/\s+/g, " ");
  return party || null;
}

/** "Payslip, October 2026" for payslips, "Invoice, Delta Clinic" for types not tied to a person, the type name otherwise. */
export function documentTitle(type: Pick<DocumentType, "id" | "name" | "subject" | "partyField">, fields: DocumentFields): string {
  if (type.id === "payslip" && typeof fields.payMonth === "string" && fields.payMonth) return `${type.name}, ${monthLabel(fields.payMonth)}`;
  const party = documentParty(type, fields);
  return party ? `${type.name}, ${party}` : type.name;
}

function titleFor(typeId: DocumentTypeId, fields: DocumentFields): string {
  return documentTitle(typeById(typeId), fields);
}

function partyFor(doc: Pick<DocumentRecord, "typeId" | "fields">): string | null {
  const type = DOCUMENT_TYPES.find((t) => t.id === doc.typeId);
  return type ? documentParty(type, doc.fields) : null;
}

function personOf(id: string): Person {
  return people.find((p) => p.id === id) ?? notFound("That person");
}

/** Splits a gross salary (poisha) into basic 60%, house rent 30% and the rest medical, in whole taka. Integer maths only. */
export function salarySplit(gross: number) {
  const basic = Math.floor((gross * 3) / 500) * 100;
  const houseRent = Math.floor((gross * 3) / 1000) * 100;
  return { basic, houseRent, medical: gross - basic - houseRent };
}

export interface Seed {
  id: string;
  typeId: DocumentTypeId;
  entityId: EntityId;
  /** Left out for types not tied to a person (`subject: "none"`). */
  personId?: string;
  ref?: string;
  issued?: string;
  issuedBy?: string;
  fields: DocumentFields;
  revoked?: { at: string; by: string; reason: string };
  draft?: boolean;
}

export const SEEDS: Seed[] = [
  // Company
  { id: "doc_s01", typeId: "appointment-letter", entityId: "solutions", personId: "usr_misbah", ref: "BMS/HR/2025/0058", issued: "2025-03-02T05:10:00Z", issuedBy: "usr_tanvir", fields: { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 65_000_00, workLocation: "Dhaka office", probationEnds: "2025-06-01" } },
  { id: "doc_s02", typeId: "payslip", entityId: "solutions", personId: "usr_misbah", ref: "BMS/FIN/2026/0112", issued: "2026-10-01T04:00:00Z", issuedBy: "usr_sadia", fields: { payMonth: "2026-09", position: "Software Developer", ...salarySplit(75_000_00), deductions: 2_500_00 } },
  { id: "doc_s03", typeId: "payslip", entityId: "solutions", personId: "usr_misbah", ref: "BMS/FIN/2026/0128", issued: "2026-11-01T04:00:00Z", issuedBy: "usr_sadia", fields: { payMonth: "2026-10", position: "Software Developer", ...salarySplit(75_000_00), deductions: 2_500_00 } },
  { id: "doc_s04", typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", ref: "BMS/HR/2026/0137", issued: "2026-11-09T06:20:00Z", issuedBy: "usr_farhan", fields: { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Home loan application, City Bank" } },
  { id: "doc_s05", typeId: "offer-letter", entityId: "solutions", personId: "usr_imran", ref: "BMS/HR/2026/0096", issued: "2026-07-20T07:45:00Z", issuedBy: "usr_tanvir", fields: { position: "Software Developer", startDate: "2026-08-03", monthlySalary: 60_000_00, probation: "3 months", reportingTo: "Farhan Mahmud, Lead Developer", offerValidUntil: "2026-07-27" } },
  { id: "doc_s06", typeId: "appointment-letter", entityId: "solutions", personId: "usr_imran", ref: "BMS/HR/2026/0101", issued: "2026-08-03T04:30:00Z", issuedBy: "usr_tanvir", fields: { position: "Software Developer", joiningDate: "2026-08-03", monthlySalary: 60_000_00, workLocation: "Dhaka office", probationEnds: "2026-11-02" } },
  { id: "doc_s07", typeId: "release-letter", entityId: "solutions", personId: "usr_jamal", ref: "BMS/HR/2026/0118", issued: "2026-09-30T08:00:00Z", issuedBy: "usr_sadia", fields: { position: "Software Developer", joiningDate: "2025-03-02", releaseDate: "2026-09-30", note: "All company equipment has been returned and accounts are settled." } },
  { id: "doc_s08", typeId: "experience-certificate", entityId: "solutions", personId: "usr_jamal", ref: "BMS/HR/2026/0119", issued: "2026-09-30T08:05:00Z", issuedBy: "usr_sadia", fields: { position: "Software Developer", joiningDate: "2025-03-02", lastWorkingDay: "2026-09-30", responsibilities: "Built and maintained the billing service for client projects and mentored two junior developers." } },
  { id: "doc_s09", typeId: "employment-certificate", entityId: "solutions", personId: "usr_karim", ref: "BMS/HR/2026/0124", issued: "2026-10-14T05:00:00Z", issuedBy: "usr_farhan", fields: { position: "Designer", joiningDate: "2025-02-03", purpose: "Visa application, Embassy of Japan" }, revoked: { at: "2026-10-14T09:12:00Z", by: "usr_tanvir", reason: "Issued with the wrong joining date. Replaced by BMS/HR/2026/0125." } },
  { id: "doc_s10", typeId: "employment-certificate", entityId: "solutions", personId: "usr_karim", ref: "BMS/HR/2026/0125", issued: "2026-10-14T09:15:00Z", issuedBy: "usr_tanvir", fields: { position: "Designer", joiningDate: "2025-03-02", purpose: "Visa application, Embassy of Japan" } },
  { id: "doc_s11", typeId: "noc", entityId: "solutions", personId: "usr_farhan", ref: "BMS/HR/2026/0141", issued: "2026-11-16T06:40:00Z", issuedBy: "usr_tanvir", fields: { position: "Lead Developer", purpose: "Travel to Kuala Lumpur, Malaysia, to speak at the Asia Web Engineering Conference.", fromDate: "2026-12-06", toDate: "2026-12-11" } },
  { id: "doc_s12", typeId: "salary-certificate", entityId: "solutions", personId: "usr_karim", draft: true, fields: { position: "Designer", joiningDate: "2025-03-02", monthlySalary: 65_000_00 } },
  {
    id: "doc_s13",
    typeId: "payment-voucher",
    entityId: "solutions",
    ref: "BMS/FIN/2026/0142",
    issued: "2026-11-16T09:00:00Z",
    issuedBy: "usr_sadia",
    fields: {
      payee: "Banani Properties Ltd",
      accountHead: "Office rent",
      against: "Office lease, House 12, Road 7, Banani",
      items: serializeLineItems([
        { description: "Office rent, November 2026", unit: "month", quantity: 1, unitPrice: 1_80_000_00 },
        { description: "Service charge, November 2026", unit: "month", quantity: 1, unitPrice: 12_500_00 },
      ]),
      paymentMode: "Bank transfer",
      paymentRef: "City Bank transfer CB-26111604",
      preparedBy: "Sadia Chowdhury, Office Manager",
      approvedBy: "Tanvir Hasan, Chief Operating Officer",
    },
  },
  {
    id: "doc_s14",
    typeId: "work-order",
    entityId: "solutions",
    ref: "BMS/PRC/2026/0143",
    issued: "2026-11-16T10:30:00Z",
    issuedBy: "usr_tanvir",
    fields: {
      vendor: "Linkup Networks Ltd",
      vendorContact: "Shafiq Ahmed, 01711 402 318",
      items: serializeLineItems([
        { description: "Cat 6 network cabling, 3rd floor", unit: "point", quantity: 24, unitPrice: 2_200_00 },
        { description: "Network rack installation and labelling", unit: "job", quantity: 1, unitPrice: 18_000_00 },
      ]),
      workAt: "Dhaka office, 3rd floor",
      completeBy: "2026-11-30",
      paymentTerms: "Within 30 days of completion, against invoice",
      warranty: "One year on cabling and workmanship",
      approvedBy: "Tanvir Hasan, Chief Operating Officer",
    },
  },
  {
    id: "doc_s15",
    typeId: "invoice",
    entityId: "solutions",
    ref: "BMS/SAL/2026/0144",
    issued: "2026-11-17T05:30:00Z",
    issuedBy: "usr_tanvir",
    fields: {
      clientName: "Delta Clinic Ltd",
      clientAddress: "House 45, Road 11, Dhanmondi, Dhaka 1209",
      attention: "Dr Nusrat Jahan, Managing Director",
      clientOrderRef: "DCL/IT/2026/017",
      dueDate: "2026-12-17",
      subject: "Patient appointment system, milestone 2",
      items: serializeLineItems([
        { description: "Online booking and reminders, milestone 2", unit: "milestone", quantity: 1, unitPrice: 3_50_000_00 },
        { description: "Staff training", unit: "day", quantity: 2, unitPrice: 15_000_00 },
      ]),
      vatRate: 15,
      bankName: "City Bank PLC, Gulshan branch",
      accountNumber: "1502 3344 7788 01",
      routingNumber: "225261732",
    },
  },
  {
    id: "doc_s16",
    typeId: "office-order",
    entityId: "solutions",
    draft: true,
    fields: {
      addressedTo: "All staff, Big-Matrix Solutions Ltd.",
      subject: "Office closed on Victory Day",
      body: "The office will be closed on Wednesday 16 December 2026 for Victory Day. Work resumes on Thursday 17 December.",
    },
  },
  // Lab
  { id: "doc_l01", typeId: "appointment-letter", entityId: "lab", personId: "usr_ayesha", ref: "BML/HR/2025/0012", issued: "2025-03-02T05:30:00Z", issuedBy: "usr_monir", fields: { position: "Researcher", joiningDate: "2025-03-02", monthlySalary: 85_000_00, workLocation: "Lab, Dhaka" } },
  { id: "doc_l02", typeId: "internship-certificate", entityId: "lab", personId: "usr_nadia", ref: "BML/HR/2026/0021", issued: "2026-06-30T06:00:00Z", issuedBy: "usr_rafi", fields: { position: "Research intern", internshipStart: "2026-01-04", internshipEnd: "2026-06-30", projectSummary: "Collected and labelled field data for the Monsoon Sensors project and helped write the calibration report." } },
  { id: "doc_l03", typeId: "payslip", entityId: "lab", personId: "usr_ayesha", ref: "BML/FIN/2026/0029", issued: "2026-11-01T04:10:00Z", issuedBy: "usr_sadia", fields: { payMonth: "2026-10", position: "Researcher", ...salarySplit(95_000_00), deductions: 4_200_00 } },
  { id: "doc_l04", typeId: "offer-letter", entityId: "lab", personId: "usr_ruma", ref: "BML/HR/2026/0027", issued: "2026-11-02T05:00:00Z", issuedBy: "usr_rafi", fields: { position: "Research Assistant", startDate: "2026-12-01", monthlySalary: 45_000_00, probation: "6 months", reportingTo: "Ayesha Rahman, Researcher", offerValidUntil: "2026-11-20" } },
  { id: "doc_l05", typeId: "noc", entityId: "lab", personId: "usr_tahmina", ref: "BML/HR/2026/0030", issued: "2026-11-12T07:00:00Z", issuedBy: "usr_monir", fields: { position: "Researcher", purpose: "Travel to Singapore to present the Bangla NLP Corpus paper at the ACL Asia workshop.", fromDate: "2026-11-29", toDate: "2026-12-04" } },
  { id: "doc_l06", typeId: "appointment-letter", entityId: "lab", personId: "usr_ruma", draft: true, fields: { position: "Research Assistant", joiningDate: "2026-12-01", monthlySalary: 45_000_00 } },
  {
    id: "doc_l07",
    typeId: "purchase-order",
    entityId: "lab",
    ref: "BML/PRC/2026/0031",
    issued: "2026-11-15T05:00:00Z",
    issuedBy: "usr_rafi",
    fields: {
      vendor: "Techno Scientific Supplies Ltd",
      vendorContact: "Mahmudul Hasan, 01819 220 645",
      items: serializeLineItems([
        { description: "Capacitive soil moisture sensor, v2.0", unit: "pcs", quantity: 40, unitPrice: 1_250_00 },
        { description: "ESP32 development board", unit: "pcs", quantity: 20, unitPrice: 950_00 },
        { description: "Weatherproof enclosure, IP65", unit: "pcs", quantity: 20, unitPrice: 600_00 },
      ]),
      deliverTo: "Big-Matrix R&D Lab, Dhaka",
      deliverBy: "2026-11-30",
      paymentTerms: "By bank transfer within 7 days of delivery",
      approvedBy: "Dr Monir Uddin, Chief Executive Officer",
    },
  },
  {
    id: "doc_l08",
    typeId: "promotion-letter",
    entityId: "lab",
    personId: "usr_tahmina",
    ref: "BML/HR/2026/0032",
    issued: "2026-11-16T05:00:00Z",
    issuedBy: "usr_monir",
    fields: {
      position: "Researcher",
      newPosition: "Senior Researcher",
      effectiveFrom: "2026-12-01",
      monthlySalary: 92_000_00,
      newMonthlySalary: 1_10_000_00,
      reportingTo: "Dr Monir Uddin, Chief Executive Officer",
      reason: "Her work on the Bangla NLP Corpus, from data collection to the ACL Asia paper, set the standard for the lab.",
    },
  },
  {
    id: "doc_l09",
    typeId: "certificate-of-participation",
    entityId: "lab",
    ref: "BML/ADM/2026/0033",
    issued: "2026-11-17T08:00:00Z",
    issuedBy: "usr_rafi",
    fields: {
      participantName: "Sumaiya Rahman",
      participantDetail: "Department of EEE, North South University",
      eventName: "Monsoon Sensors field workshop",
      startDate: "2026-11-10",
      endDate: "2026-11-12",
      venue: "Big-Matrix R&D Lab, Dhaka",
      summary: "Building, calibrating and deploying low-cost soil moisture sensors.",
      leadName: "Ayesha Rahman, Researcher",
    },
  },
];

function fromSeed(seed: Seed): DocumentRecord {
  const created = seed.issued ?? "2026-11-17T08:00:00Z";
  return {
    id: seed.id,
    typeId: seed.typeId,
    typeName: typeById(seed.typeId).name,
    title: titleFor(seed.typeId, seed.fields),
    templateId: `${seed.entityId}/${seed.typeId}`,
    entityId: seed.entityId,
    person: seed.personId ? personRef(seed.personId) : null,
    fields: seed.fields,
    referenceNumber: seed.draft ? null : (seed.ref ?? null),
    status: seed.draft ? "draft" : seed.revoked ? "revoked" : "issued",
    createdAt: created,
    updatedAt: seed.revoked?.at ?? created,
    issuedAt: seed.draft ? null : created,
    issuedBy: seed.issuedBy ? personRef(seed.issuedBy) : null,
    signatory: seed.draft ? null : SIGNATORIES[seed.entityId],
    revokedAt: seed.revoked?.at ?? null,
    revokedBy: seed.revoked ? personRef(seed.revoked.by) : null,
    revokedReason: seed.revoked?.reason ?? null,
  };
}

export const UPLOAD_SEEDS: Array<Omit<UploadedDocument, "owner"> & { ownerId: string }> = [
  { id: "upl_01", ownerId: "usr_misbah", title: "CV", kind: "cv", fileName: "misbah-khan-cv-2026.pdf", size: 248_000, mimeType: "application/pdf", uploadedAt: "2026-02-11T09:20:00Z" },
  { id: "upl_02", ownerId: "usr_misbah", title: "National ID, both sides", kind: "nid", fileName: "nid-front-back.jpg", size: 1_240_000, mimeType: "image/jpeg", uploadedAt: "2025-03-02T06:00:00Z" },
  { id: "upl_03", ownerId: "usr_misbah", title: "Signed NDA", kind: "contract", fileName: "nda-signed.pdf", size: 412_000, mimeType: "application/pdf", uploadedAt: "2025-03-03T05:15:00Z" },
  { id: "upl_04", ownerId: "usr_ayesha", title: "CV", kind: "cv", fileName: "ayesha-rahman-cv.pdf", size: 310_000, mimeType: "application/pdf", uploadedAt: "2025-02-20T10:00:00Z" },
  { id: "upl_05", ownerId: "usr_farhan", title: "AWS certificate", kind: "certificate", fileName: "aws-developer-associate.pdf", size: 520_000, mimeType: "application/pdf", uploadedAt: "2026-05-18T11:30:00Z" },
];

interface Store {
  documents: Array<DocumentRecord & { discardedAt?: string | null }>;
  uploads: UploadedDocument[];
  /** Views of other people's documents, standing in for the audit log. */
  viewLog: Array<{ documentId: string; viewerId: string; at: string }>;
}

let store: Store = freshStore();

function freshStore(): Store {
  return {
    documents: SEEDS.map(fromSeed),
    uploads: UPLOAD_SEEDS.map(({ ownerId, ...u }) => ({ ...u, owner: personRef(ownerId) })),
    viewLog: [],
  };
}

/** Restores the seed documents, for tests. */
export function resetMockDocuments(): void {
  store = freshStore();
  resetMockHub();
  resetMockDocumentRequests();
}

/** Audit entries written when an Admin or Superadmin opens someone else's document. For tests. */
export function mockDocumentViewLog(): ReadonlyArray<{ documentId: string; viewerId: string; at: string }> {
  return store.viewLog;
}

function live() {
  return store.documents.filter((d) => !d.discardedAt);
}

function strip(doc: DocumentRecord & { discardedAt?: string | null }): DocumentRecord {
  const { discardedAt: _discarded, ...rest } = doc;
  return rest;
}

function newestFirst(a: DocumentRecord, b: DocumentRecord): number {
  return (b.issuedAt ?? b.updatedAt).localeCompare(a.issuedAt ?? a.updatedAt);
}

function findDoc(id: string) {
  return live().find((d) => d.id === id) ?? notFound("That document");
}

function dhakaYear(iso: string): string {
  return dhakaDayKey(iso).slice(0, 4);
}

/** Next reference number for the entity and the current Dhaka year: one sequence per entity per year. */
export function nextReferenceNumber(entityId: EntityId, typeId: DocumentTypeId, at: string = nowIso()): string {
  const prefix = ENTITY_PREFIX[entityId];
  const year = dhakaYear(at);
  let max = 0;
  for (const doc of store.documents) {
    const match = doc.referenceNumber?.match(/^([A-Z]+)\/[A-Z]+\/(\d{4})\/(\d+)$/);
    if (match && match[1] === prefix && match[2] === year) max = Math.max(max, Number(match[3]));
  }
  return `${prefix}/${typeById(typeId).department}/${year}/${String(max + 1).padStart(4, "0")}`;
}

/** "Misbah Khan" -> "M. K."; titles like "Dr" are left out. */
export function holderInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter((part) => part && !/^(dr|mr|mrs|ms|prof)\.?$/i.test(part))
    .map((part) => `${part.charAt(0).toUpperCase()}.`)
    .join(" ");
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

/** Checks values against the type's fields, and the issuer's own wording. Returns a message per field that needs fixing. */
export function validateDocumentFields(type: DocumentType, fields: DocumentFields): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const def of type.fields) {
    const value = fields[def.id];
    if (def.kind === "items") {
      const problem = lineItemsProblem(value, def.required);
      if (problem) problems[def.id] = problem;
      continue;
    }
    const empty = value === undefined || value === "";
    if (empty) {
      if (def.required) problems[def.id] = def.kind === "choice" ? `Choose the ${def.label.toLowerCase()}.` : `Enter the ${def.label.toLowerCase()}.`;
      continue;
    }
    if (def.kind === "money" && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) {
      problems[def.id] = `Enter the ${def.label.toLowerCase()} in taka, such as 45,000.`;
    } else if (def.kind === "number" && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
      problems[def.id] = `Enter the ${def.label.toLowerCase()} as a number of 0 or more.`;
    } else if (def.kind === "choice" && (typeof value !== "string" || !(def.options ?? []).includes(value))) {
      problems[def.id] = `Choose the ${def.label.toLowerCase()} from the list.`;
    } else if (def.kind === "date" && (typeof value !== "string" || !DAY.test(value))) {
      problems[def.id] = `Choose a date for ${def.label.toLowerCase()}.`;
    } else if (def.kind === "month" && (typeof value !== "string" || !MONTH.test(value))) {
      problems[def.id] = "Choose the pay month.";
    } else if ((def.kind === "text" || def.kind === "longtext") && typeof value !== "string") {
      problems[def.id] = `Enter the ${def.label.toLowerCase()} as text.`;
    }
  }
  for (const [key, value] of Object.entries(fields)) {
    if (key.startsWith(DOCUMENT_TEXT_PREFIX) && (typeof value !== "string" || value.length > 2000)) {
      problems[key] = "Keep each piece of text under 2,000 characters.";
    } else if (key.startsWith(DOCUMENT_OPTION_PREFIX) && value !== 0 && value !== 1) {
      problems[key] = "Turn the option on or off.";
    }
  }
  return problems;
}

function matchesQuery(doc: DocumentRecord, query: DocumentHubQuery): boolean {
  if (query.entity && query.entity !== "all" && doc.entityId !== query.entity) return false;
  if (query.type && doc.typeId !== query.type) return false;
  if (query.personId && doc.person?.id !== query.personId) return false;
  if (query.status && doc.status !== query.status) return false;
  const q = query.q?.trim().toLowerCase();
  if (q) {
    const haystack = [doc.title, doc.referenceNumber ?? "", doc.person?.name ?? "", partyFor(doc) ?? ""].join(" ").toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

function requireAdmin(): void {
  requireLevel("admin", "Only Admins and Superadmins can use the Document Hub.");
}

function prefillFields(type: DocumentType, person: Person): DocumentFields {
  const gross = SALARY_POISHA[person.id] ?? 0;
  const split = salarySplit(gross);
  const values: DocumentFields = {
    position: person.title ?? person.role.name,
    joiningDate: dhakaDayKey(person.joinedAt),
    monthlySalary: gross,
    basic: split.basic,
    houseRent: split.houseRent,
    medical: split.medical,
  };
  const out: DocumentFields = {};
  for (const def of type.fields) {
    const value = values[def.id];
    if (def.prefilled && value !== undefined) out[def.id] = value;
  }
  return out;
}

// ---------- Mock ----------

export function mockDocumentsApi(): DocumentsApi {
  return {
    ...mockHubMethods({
      documents: () => live().map(strip),
      uploads: () => store.uploads,
      addUpload: (upload) => store.uploads.push(upload),
      party: partyFor,
    }),
    ...mockRequestMethods({
      typeName: (id) => typeById(id).name,
      referenceOf: (documentId) => store.documents.find((d) => d.id === documentId)?.referenceNumber ?? null,
    }),
    mine: () =>
      mockList(
        () => {
          const me = viewer();
          return {
            documents: live()
              .filter((d) => d.person?.id === me.id && d.status !== "draft")
              .map(strip)
              .sort(newestFirst),
            uploads: store.uploads
              .filter((u) => u.owner.id === me.id && !mockUploadArchived(u.id))
              .map((u) => {
                const changes = mockChangesFor(me.id, u.id);
                return changes ? { ...u, changes } : u;
              })
              .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
            projectFiles: mockProjectFilesFor(me.id),
          };
        },
        () => ({ documents: [], uploads: [], projectFiles: [] }),
      ),

    hub: (query = {}) =>
      mockList(
        () => {
          requireAdmin();
          return live()
            .filter((d) => matchesQuery(d, query))
            .map(strip)
            .sort(newestFirst);
        },
        () => {
          requireAdmin();
          return [];
        },
      ),

    get: (id) =>
      mockRead(() => {
        const me = viewer();
        const doc = findDoc(id);
        const own = doc.person?.id === me.id;
        if (!hasLevel("admin", me) && (!own || doc.status === "draft")) {
          throw new ApiError("forbidden", "You can open only your own documents.", 403);
        }
        const audited = !own;
        if (audited) store.viewLog.push({ documentId: doc.id, viewerId: me.id, at: nowIso() });
        return { ...strip(doc), viewAudited: audited };
      }),

    types: () =>
      mockList(
        () => DOCUMENT_TYPES,
        () => [],
      ),

    prefill: (input) =>
      mockRead(() => {
        requireAdmin();
        const type = typeById(input.typeId);
        if (!type.entityIds.includes(input.entityId)) invalid("This entity has no template for that document type yet.");
        let fields: DocumentFields = {};
        if (type.subject === "person") {
          if (!input.personId) invalid("Choose the person this document is for.", { fields: { personId: "Choose a person." } });
          fields = prefillFields(type, personOf(input.personId));
        }
        return {
          fields,
          nextReferenceNumber: nextReferenceNumber(input.entityId, input.typeId),
          signatory: SIGNATORIES[input.entityId],
        };
      }),

    signers: () =>
      mockList(
        () => {
          requireAdmin();
          return mockSigners();
        },
        () => {
          requireAdmin();
          return [];
        },
      ),

    issue: (input) =>
      mockWrite(() => {
        requireAdmin();
        const type = typeById(input.typeId);
        if (!type.entityIds.includes(input.entityId)) invalid("This entity has no template for that document type yet.");
        let person: Person | null = null;
        if (type.subject === "person") {
          if (!input.personId) invalid("Choose the person this document is for.", { fields: { personId: "Choose a person." } });
          person = personOf(input.personId);
          if (person.status === "invited" && input.typeId !== "offer-letter" && input.typeId !== "appointment-letter") {
            invalid(`${person.name} has not joined yet. Issue an offer or appointment letter first.`);
          }
        }
        const problems = validateDocumentFields(type, input.fields);
        if (Object.keys(problems).length > 0) invalid("Some fields need fixing before you issue.", { fields: problems });

        const signatory = input.signatoryUserId ? mockSignatory(input.signatoryUserId) : null;
        const now = nowIso();
        const me = viewer();
        const existing = input.draftId ? findDoc(input.draftId) : undefined;
        if (existing && existing.status !== "draft") invalid("This document is already issued. Issued documents are locked.");
        const answer = input.requestId ? answerMockRequest(input.requestId, { typeId: input.typeId, personId: person?.id ?? null }) : null;
        const record: DocumentRecord = {
          id: existing?.id ?? newId("doc"),
          typeId: input.typeId,
          typeName: type.name,
          title: titleFor(input.typeId, input.fields),
          templateId: `${input.entityId}/${input.typeId}`,
          entityId: input.entityId,
          person: person ? personRef(person.id) : null,
          fields: { ...input.fields },
          referenceNumber: nextReferenceNumber(input.entityId, input.typeId, now),
          status: "issued",
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          issuedAt: now,
          issuedBy: personRef(me.id),
          signatory: signatory ?? SIGNATORIES[input.entityId],
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
        };
        if (existing) Object.assign(existing, record);
        else store.documents.push(record);
        answer?.(record.id);
        return record;
      }),

    saveDraft: (input) =>
      mockWrite(() => {
        requireAdmin();
        const type = typeById(input.typeId);
        if (input.entityId && !type.entityIds.includes(input.entityId)) invalid("This entity has no template for that document type yet.");
        // Types not tied to a person never hold one, whatever the form sends.
        const person: PersonRef | null = type.subject === "person" && input.personId ? personRef(personOf(input.personId).id) : null;
        const entityId = input.entityId ?? null;
        const now = nowIso();
        const patch = {
          typeId: input.typeId,
          typeName: type.name,
          title: titleFor(input.typeId, input.fields),
          templateId: entityId ? `${entityId}/${input.typeId}` : null,
          entityId,
          person,
          fields: { ...input.fields },
          updatedAt: now,
        };
        if (input.id) {
          const draft = findDoc(input.id);
          if (draft.status !== "draft") invalid("Only drafts can be changed. Issued documents are locked.");
          Object.assign(draft, patch);
          return strip(draft);
        }
        const record: DocumentRecord = {
          id: newId("doc"),
          ...patch,
          referenceNumber: null,
          status: "draft",
          createdAt: now,
          issuedAt: null,
          issuedBy: null,
          signatory: null,
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
        };
        store.documents.push(record);
        return record;
      }),

    discardDraft: (id) =>
      mockWrite(() => {
        requireAdmin();
        const draft = findDoc(id);
        if (draft.status !== "draft") invalid("Only drafts can be discarded. Revoke an issued document instead.");
        draft.discardedAt = nowIso();
      }),

    restoreDraft: (id) =>
      mockWrite(() => {
        requireAdmin();
        const draft = store.documents.find((d) => d.id === id) ?? notFound("That draft");
        draft.discardedAt = null;
        return strip(draft);
      }),

    revoke: (id, reason) =>
      mockWrite(() => {
        requireAdmin();
        const doc = findDoc(id);
        if (doc.status !== "issued") invalid(doc.status === "revoked" ? "This document is already revoked." : "Only issued documents can be revoked.");
        const why = reason.trim();
        if (why.length < 10) invalid("Say why in at least 10 characters, so the record explains it.", { fields: { reason: "Too short" } });
        const now = nowIso();
        Object.assign(doc, { status: "revoked", revokedAt: now, revokedBy: personRef(viewer().id), revokedReason: why, updatedAt: now });
        return strip(doc);
      }),

    uploadFileUrl: (uploadId, options) => mockRead(() => blobUrl(uploadId, options)),
    upload: ({ file, ...input }) =>
      mockWrite(() => {
        const title = input.title.trim();
        if (!title) invalid("Give the file a name, such as CV or Signed contract.");
        if (input.size > 10 * 1024 * 1024) invalid("Choose a file of 10 MB or less.");
        const record: UploadedDocument = {
          id: newId("upl"),
          title,
          kind: input.kind,
          fileName: input.fileName,
          size: input.size,
          mimeType: input.mimeType,
          uploadedAt: nowIso(),
          owner: personRef(viewer().id),
        };
        if (file) rememberBlob(file, record.id);
        store.uploads.push(record);
        return record;
      }),

    verify: (referenceNumber) =>
      mockRead(() => {
        const ref = referenceNumber.trim().toUpperCase();
        const doc = live().find((d) => d.referenceNumber === ref && d.status !== "draft");
        if (!doc || !doc.entityId || !doc.issuedAt) return null;
        // Initials of the person, or of the party for documents not tied to a person.
        const holder = doc.person?.name ?? partyFor(doc) ?? "";
        const entity = entities.find((e) => e.id === doc.entityId);
        return {
          referenceNumber: ref,
          valid: doc.status === "issued",
          status: doc.status === "revoked" ? "revoked" : "issued",
          typeName: typeById(doc.typeId).name,
          entityId: doc.entityId,
          entityName: entity?.legalName ?? doc.entityId,
          issuedAt: doc.issuedAt,
          holderInitials: holderInitials(holder),
          revokedAt: doc.revokedAt,
        } satisfies DocumentVerification;
      }),
  };
}

// ---------- HTTP ----------

export function httpDocumentsApi(http: Http): DocumentsApi {
  const path = (id: string) => `/v1/documents/${encodeURIComponent(id)}`;
  return {
    mine: () => http.get("/v1/me/documents"),
    hub: (query = {}) => http.get(`/v1/documents${qs({ ...query })}`),
    get: (id) => http.get(path(id)),
    types: () => http.get("/v1/document-types"),
    prefill: (input) => http.post("/v1/documents/prefill", input),
    // The API issues a draft: create one first when there is none (docs/07-api, Document Hub).
    issue: async ({ draftId, requestId, ...input }) => {
      const id = draftId ?? (await http.post<DocumentRecord>("/v1/documents", input)).id;
      return http.post(`${path(id)}/issue`, { fields: input.fields, ...(requestId ? { requestId } : {}), ...(input.signatoryUserId ? { signatoryUserId: input.signatoryUserId } : {}) });
    },
    signers: () => http.get("/v1/documents/signers"),
    myRequests: () => http.get("/v1/me/document-requests"),
    requestDocument: (input) => http.post("/v1/me/document-requests", input),
    withdrawRequest: (id) => http.post(`/v1/me/document-requests/${encodeURIComponent(id)}/withdraw`),
    requests: (query = {}) => http.get(`/v1/document-requests${qs({ ...query })}`),
    declineRequest: (id, reason) => http.post(`/v1/document-requests/${encodeURIComponent(id)}/decline`, { reason }),
    saveDraft: ({ id, ...input }) => (id ? http.patch(path(id), input) : http.post("/v1/documents", input)),
    discardDraft: (id) => http.delete(path(id)),
    restoreDraft: (id) => http.post(`${path(id)}/restore`),
    revoke: (id, reason) => http.post(`${path(id)}/revoke`, { reason }),
    upload: async ({ file, ...input }) => {
      const { uploadUrl, expiresAt: _expiresAt, ...record } = await http.post<UploadedDocument & { uploadUrl: string; expiresAt: string }>("/v1/me/documents/uploads", input);
      if (file) await http.putBlob(uploadUrl, file);
      return record;
    },
    uploadFileUrl: async (uploadId, options) => (await http.get<{ url: string }>(`/v1/documents/uploads/${encodeURIComponent(uploadId)}/url${fileUrlQuery(options)}`)).url,
    verify: async (ref) => {
      try {
        return await http.get<DocumentVerification>(`/v1/verify/${encodeURIComponent(ref)}`);
      } catch (error) {
        if (error instanceof ApiError && error.code === "not_found") return null;
        throw error;
      }
    },

    categories: () => http.get("/v1/document-categories"),
    createCategory: (input) => http.post("/v1/document-categories", input),
    updateCategory: (id, patch) => http.patch(`/v1/document-categories/${encodeURIComponent(id)}`, patch),
    hubItems: (query = {}) => http.get(`/v1/hub/items${qs({ ...query })}`),
    hubCounts: (entity) => http.get(`/v1/hub/counts${qs({ entity })}`),
    hubItem: (kind, id) => http.get(`/v1/hub/items/${kind}/${encodeURIComponent(id)}`),
    updateHubItem: (ref, patch) => http.patch(`/v1/hub/items/${ref.kind}/${encodeURIComponent(ref.id)}`, patch),
    bulkHub: (input) => http.post("/v1/hub/bulk", input),
    createLibraryItem: (input) => http.post("/v1/library", input),
    addLibraryFile: async (itemId, { file, ...input }) => {
      const { uploadUrl, expiresAt: _expiresAt, ...item } = await http.post<LibraryItem & { uploadUrl: string; expiresAt: string }>(
        `/v1/library/${encodeURIComponent(itemId)}/files`,
        input,
      );
      if (file) await http.putBlob(uploadUrl, file);
      return item;
    },
    libraryFileUrl: async (fileId, options) => (await http.get<{ url: string }>(`/v1/library/files/${encodeURIComponent(fileId)}/url${fileUrlQuery(options)}`)).url,
    addPersonFile: async ({ file, personId, ...input }) => {
      const { uploadUrl, expiresAt: _expiresAt, ...item } = await http.post<HubItem & { uploadUrl: string; expiresAt: string }>(
        `/v1/people/${encodeURIComponent(personId)}/files`,
        input,
      );
      if (file) await http.putBlob(uploadUrl, file);
      return item;
    },
    dismissFileChanges: (uploadId) => http.post(`/v1/me/documents/uploads/${encodeURIComponent(uploadId)}/changes/dismiss`),
    hubHistory: (kind, id) => http.get(`/v1/hub/items/${kind}/${encodeURIComponent(id)}/history`),
    deleteLibraryItem: (id) => http.delete(`/v1/library/${encodeURIComponent(id)}`),
    deletionRequests: () => http.get("/v1/library/deletion-requests"),
    approveDeletion: async (id) => {
      await http.post(`/v1/library/deletion-requests/${encodeURIComponent(id)}/approve`);
    },
    declineDeletion: async (id, note) => {
      await http.post(`/v1/library/deletion-requests/${encodeURIComponent(id)}/decline`, note ? { note } : {});
    },
    withdrawDeletion: async (id) => {
      await http.post(`/v1/library/deletion-requests/${encodeURIComponent(id)}/withdraw`);
    },
    explorer: (query = {}) => http.get(`/v1/explorer${qs({ owner: query.owner, folder: query.folder ?? undefined })}`),
    explorerSharedWithMe: () => http.get("/v1/explorer/shared-with-me"),
    explorerShares: () => http.get("/v1/explorer/shares"),
    setExplorerShares: (userIds) => http.put("/v1/explorer/shares", { userIds }),
    createExplorerFolder: (input) => http.post("/v1/explorer/folders", input),
    updateExplorerFolder: (id, patch) => http.patch(`/v1/explorer/folders/${encodeURIComponent(id)}`, patch),
    deleteExplorerFolder: (id) => http.delete(`/v1/explorer/folders/${encodeURIComponent(id)}`),
    placeInExplorer: (input) => http.post("/v1/explorer/place", input),
    storage: () => http.get("/v1/storage"),
    storedFiles: () => http.get("/v1/storage/files"),
    startExport: (count) => http.post("/v1/storage/export", { count }),
    storedFileUrl: async (fileId, options) => (await http.get<{ url: string }>(`/v1/storage/files/${encodeURIComponent(fileId)}/url${fileUrlQuery(options)}`)).url,
  };
}
