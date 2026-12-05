import type {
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
  DocumentSignatory,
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
import { dhakaDayKey } from "@big-brain/shared";
import { ApiError } from "../errors";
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
  /** Field values from the person's profile and Finance records, and the next reference number. Admin and Superadmin. */
  prefill(input: DocumentPrefillInput): Promise<DocumentPrefill>;
  /** Issues a document: assigns the next reference number for the entity and year, and locks it. Admin and Superadmin. */
  issue(input: IssueDocumentInput): Promise<DocumentRecord>;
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
  uploadFileUrl(uploadId: string): Promise<string>;
  /** Public. Null when no document has this reference number. */
  verify(referenceNumber: string): Promise<DocumentVerification | null>;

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
  libraryFileUrl(fileId: string): Promise<string>;
  /** Adds a file to someone's folder. */
  addPersonFile(input: PersonFileInput): Promise<HubItem>;
  /** The owner hides the notice about a Superadmin's change to their file. */
  dismissFileChanges(uploadId: string): Promise<void>;
  /** What happened to an item, newest first. */
  hubHistory(kind: HubItemKind, id: string): Promise<HubHistoryEntry[]>;

  // ---------- Storage meter and export (Superadmin) ----------
  storage(): Promise<StorageUsage>;
  /** Every stored file with its export path. Audited. */
  storedFiles(): Promise<StoredFile[]>;
  /** Records the start of an export in the audit log. */
  startExport(count: number): Promise<void>;
  /** A short-lived download link for any stored file, for the export. */
  storedFileUrl(fileId: string): Promise<string>;
}

// ---------- Mock data ----------

const ENTITY_PREFIX: Record<EntityId, string> = { solutions: "BMS", lab: "BML" };

export const SIGNATORIES: Record<EntityId, DocumentSignatory> = {
  solutions: { name: "Tanvir Hasan", title: "Chief Operating Officer" },
  lab: { name: "Dr Monir Uddin", title: "Chief Executive Officer" },
};

const BOTH: EntityId[] = ["solutions", "lab"];

const position = { id: "position", label: "Position", kind: "text", required: true, prefilled: true } as const;
const joiningDate = { id: "joiningDate", label: "Joining date", kind: "date", required: true, prefilled: true } as const;

/** Document types at launch. Vouchers, invoices, quotations and notices are not tied to a person and come later. */
export const DOCUMENT_TYPES: DocumentType[] = [
  {
    id: "offer-letter",
    name: "Offer letter",
    description: "Offers a position with salary and start date, before the person joins.",
    department: "HR",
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
    entityIds: BOTH,
    fields: [position, joiningDate, { id: "purpose", label: "Purpose", kind: "text", required: false }],
  },
  {
    id: "internship-certificate",
    name: "Internship certificate",
    description: "Records an internship with its dates and the work done.",
    department: "HR",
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

function titleFor(typeId: DocumentTypeId, fields: DocumentFields): string {
  const type = typeById(typeId);
  if (typeId === "payslip" && typeof fields.payMonth === "string" && fields.payMonth) return `${type.name}, ${monthLabel(fields.payMonth)}`;
  return type.name;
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
  personId: string;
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
  // Lab
  { id: "doc_l01", typeId: "appointment-letter", entityId: "lab", personId: "usr_ayesha", ref: "BML/HR/2025/0012", issued: "2025-03-02T05:30:00Z", issuedBy: "usr_monir", fields: { position: "Researcher", joiningDate: "2025-03-02", monthlySalary: 85_000_00, workLocation: "Lab, Dhaka" } },
  { id: "doc_l02", typeId: "internship-certificate", entityId: "lab", personId: "usr_nadia", ref: "BML/HR/2026/0021", issued: "2026-06-30T06:00:00Z", issuedBy: "usr_rafi", fields: { position: "Research intern", internshipStart: "2026-01-04", internshipEnd: "2026-06-30", projectSummary: "Collected and labelled field data for the Monsoon Sensors project and helped write the calibration report." } },
  { id: "doc_l03", typeId: "payslip", entityId: "lab", personId: "usr_ayesha", ref: "BML/FIN/2026/0029", issued: "2026-11-01T04:10:00Z", issuedBy: "usr_sadia", fields: { payMonth: "2026-10", position: "Researcher", ...salarySplit(95_000_00), deductions: 4_200_00 } },
  { id: "doc_l04", typeId: "offer-letter", entityId: "lab", personId: "usr_ruma", ref: "BML/HR/2026/0027", issued: "2026-11-02T05:00:00Z", issuedBy: "usr_rafi", fields: { position: "Research Assistant", startDate: "2026-12-01", monthlySalary: 45_000_00, probation: "6 months", reportingTo: "Ayesha Rahman, Researcher", offerValidUntil: "2026-11-20" } },
  { id: "doc_l05", typeId: "noc", entityId: "lab", personId: "usr_tahmina", ref: "BML/HR/2026/0030", issued: "2026-11-12T07:00:00Z", issuedBy: "usr_monir", fields: { position: "Researcher", purpose: "Travel to Singapore to present the Bangla NLP Corpus paper at the ACL Asia workshop.", fromDate: "2026-11-29", toDate: "2026-12-04" } },
  { id: "doc_l06", typeId: "appointment-letter", entityId: "lab", personId: "usr_ruma", draft: true, fields: { position: "Research Assistant", joiningDate: "2026-12-01", monthlySalary: 45_000_00 } },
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
    person: personRef(seed.personId),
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

/** Checks values against the type's fields. Returns a message per field that needs fixing. */
export function validateDocumentFields(type: DocumentType, fields: DocumentFields): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const def of type.fields) {
    const value = fields[def.id];
    const empty = value === undefined || value === "";
    if (empty) {
      if (def.required) problems[def.id] = `Enter the ${def.label.toLowerCase()}.`;
      continue;
    }
    if (def.kind === "money" && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) {
      problems[def.id] = `Enter the ${def.label.toLowerCase()} in taka, such as 45,000.`;
    } else if (def.kind === "date" && (typeof value !== "string" || !DAY.test(value))) {
      problems[def.id] = `Choose a date for ${def.label.toLowerCase()}.`;
    } else if (def.kind === "month" && (typeof value !== "string" || !MONTH.test(value))) {
      problems[def.id] = "Choose the pay month.";
    } else if ((def.kind === "text" || def.kind === "longtext") && typeof value !== "string") {
      problems[def.id] = `Enter the ${def.label.toLowerCase()} as text.`;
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
    const haystack = [doc.title, doc.referenceNumber ?? "", doc.person?.name ?? ""].join(" ").toLowerCase();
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
        const person = personOf(input.personId);
        return {
          fields: prefillFields(type, person),
          nextReferenceNumber: nextReferenceNumber(input.entityId, input.typeId),
          signatory: SIGNATORIES[input.entityId],
        };
      }),

    issue: (input) =>
      mockWrite(() => {
        requireAdmin();
        const type = typeById(input.typeId);
        if (!type.entityIds.includes(input.entityId)) invalid("This entity has no template for that document type yet.");
        const person = personOf(input.personId);
        if (person.status === "invited" && input.typeId !== "offer-letter" && input.typeId !== "appointment-letter") {
          invalid(`${person.name} has not joined yet. Issue an offer or appointment letter first.`);
        }
        const problems = validateDocumentFields(type, input.fields);
        if (Object.keys(problems).length > 0) invalid("Some fields need fixing before you issue.", { fields: problems });

        const now = nowIso();
        const me = viewer();
        const existing = input.draftId ? findDoc(input.draftId) : undefined;
        if (existing && existing.status !== "draft") invalid("This document is already issued. Issued documents are locked.");
        const record: DocumentRecord = {
          id: existing?.id ?? newId("doc"),
          typeId: input.typeId,
          typeName: type.name,
          title: titleFor(input.typeId, input.fields),
          templateId: `${input.entityId}/${input.typeId}`,
          entityId: input.entityId,
          person: personRef(person.id),
          fields: { ...input.fields },
          referenceNumber: nextReferenceNumber(input.entityId, input.typeId, now),
          status: "issued",
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          issuedAt: now,
          issuedBy: personRef(me.id),
          signatory: SIGNATORIES[input.entityId],
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
        };
        if (existing) Object.assign(existing, record);
        else store.documents.push(record);
        return record;
      }),

    saveDraft: (input) =>
      mockWrite(() => {
        requireAdmin();
        const type = typeById(input.typeId);
        const person: PersonRef | null = input.personId ? personRef(personOf(input.personId).id) : null;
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

    uploadFileUrl: (uploadId) => mockRead(() => blobUrl(uploadId)),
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
        if (!doc || !doc.entityId || !doc.person || !doc.issuedAt) return null;
        const entity = entities.find((e) => e.id === doc.entityId);
        return {
          referenceNumber: ref,
          valid: doc.status === "issued",
          status: doc.status === "revoked" ? "revoked" : "issued",
          typeName: typeById(doc.typeId).name,
          entityId: doc.entityId,
          entityName: entity?.legalName ?? doc.entityId,
          issuedAt: doc.issuedAt,
          holderInitials: holderInitials(doc.person.name),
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
    issue: async ({ draftId, ...input }) => {
      const id = draftId ?? (await http.post<DocumentRecord>("/v1/documents", input)).id;
      return http.post(`${path(id)}/issue`, { fields: input.fields });
    },
    saveDraft: ({ id, ...input }) => (id ? http.patch(path(id), input) : http.post("/v1/documents", input)),
    discardDraft: (id) => http.delete(path(id)),
    restoreDraft: (id) => http.post(`${path(id)}/restore`),
    revoke: (id, reason) => http.post(`${path(id)}/revoke`, { reason }),
    upload: async ({ file, ...input }) => {
      const { uploadUrl, expiresAt: _expiresAt, ...record } = await http.post<UploadedDocument & { uploadUrl: string; expiresAt: string }>("/v1/me/documents/uploads", input);
      if (file) await http.putBlob(uploadUrl, file);
      return record;
    },
    uploadFileUrl: async (uploadId) => (await http.get<{ url: string }>(`/v1/documents/uploads/${encodeURIComponent(uploadId)}/url`)).url,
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
    libraryFileUrl: async (fileId) => (await http.get<{ url: string }>(`/v1/library/files/${encodeURIComponent(fileId)}/url`)).url,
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
    storage: () => http.get("/v1/storage"),
    storedFiles: () => http.get("/v1/storage/files"),
    startExport: (count) => http.post("/v1/storage/export", { count }),
    storedFileUrl: async (fileId) => (await http.get<{ url: string }>(`/v1/storage/files/${encodeURIComponent(fileId)}/url`)).url,
  };
}
