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
  | "payslip";

/** Draft until issued; issued documents are locked; revoked ones stay on record and show as Revoked on the verify page. */
export type DocumentStatus = "draft" | "issued" | "revoked";

/** How a field is entered and shown. Money is integer poisha; dates are "YYYY-MM-DD" (Dhaka calendar day). */
export type DocumentFieldKind = "text" | "longtext" | "date" | "money" | "month";

export interface DocumentFieldDef {
  id: string;
  label: string;
  kind: DocumentFieldKind;
  required: boolean;
  /** One line of help under the field. */
  hint?: string;
  /** Filled from the person's profile or Finance records when the issuer picks a person. */
  prefilled?: boolean;
}

export interface DocumentType {
  id: DocumentTypeId;
  /** "Offer letter". */
  name: string;
  /** One sentence for the choice card. */
  description: string;
  /** Department part of the reference number: "HR" in BMS/HR/2026/0142. */
  department: "HR" | "FIN";
  fields: DocumentFieldDef[];
  /** Entities that have a template for this type ("solutions/offer-letter"). */
  entityIds: EntityId[];
}

/** A field value: text and dates as strings, money as integer poisha. */
export type DocumentFieldValue = string | number;
export type DocumentFields = Record<string, DocumentFieldValue>;

/** Who signs for the entity. Signature images come later; the template shows a signature line. */
export interface DocumentSignatory {
  name: string;
  title: string;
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
}

export interface MyDocuments {
  /** Issued and revoked documents for me, newest first. Drafts never show here. */
  documents: DocumentRecord[];
  uploads: UploadedDocument[];
}

export interface DocumentHubQuery {
  entity?: EntityId | "all";
  type?: DocumentTypeId;
  personId?: string;
  status?: DocumentStatus;
  /** Matches title, reference number and person name. */
  q?: string;
}

export interface IssueDocumentInput {
  typeId: DocumentTypeId;
  entityId: EntityId;
  personId: string;
  fields: DocumentFields;
  /** Issue this draft instead of creating a new record. */
  draftId?: string;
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
  personId: string;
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
