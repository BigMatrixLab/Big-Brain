import type { LucideIcon } from "lucide-react";
import { Building2, FlaskConical } from "lucide-react";
import type { DocumentRecord, DocumentTypeId, EntityId } from "@big-brain/types";
import type { DocumentItem, DocumentKind } from "@big-brain/ui";
import type { DocumentRenderData } from "@big-brain/document-templates";
import { routes } from "@/shared/nav/routes";

/**
 * The DocumentList look for each type: letters share the letter look, certificates the certificate look,
 * money documents (vouchers, receipts, requisitions, orders) the receipt look, office orders the notice look.
 */
export const KIND_FOR_TYPE: Record<DocumentTypeId, DocumentKind> = {
  "offer-letter": "offer-letter",
  "appointment-letter": "appointment-letter",
  "experience-certificate": "experience-certificate",
  "salary-certificate": "salary-certificate",
  "employment-certificate": "employment-certificate",
  "internship-certificate": "experience-certificate",
  noc: "noc",
  "release-letter": "release-letter",
  payslip: "payslip",
  "probation-confirmation-letter": "appointment-letter",
  "promotion-letter": "appointment-letter",
  "salary-increment-letter": "appointment-letter",
  "warning-letter": "release-letter",
  "termination-letter": "release-letter",
  "recommendation-letter": "experience-certificate",
  "office-order": "notice",
  "payment-voucher": "payment-voucher",
  "money-receipt": "payment-voucher",
  "purchase-requisition": "payment-voucher",
  "cash-advance-requisition": "payment-voucher",
  "advance-settlement": "payment-voucher",
  "work-order": "invoice",
  "purchase-order": "invoice",
  quotation: "quotation",
  invoice: "invoice",
  "certificate-of-participation": "experience-certificate",
};

export const ENTITY_LABEL: Record<EntityId, { name: string; legalName: string; icon: LucideIcon }> = {
  solutions: { name: "Company", legalName: "Big-Matrix Solutions", icon: Building2 },
  lab: { name: "Lab", legalName: "Big-Matrix R&D Lab", icon: FlaskConical },
};

/** A record as a DocumentList row. Revoked documents are listed separately: DocumentList has no Revoked state. */
export function toDocumentItem(doc: DocumentRecord): DocumentItem | null {
  if (!doc.entityId || doc.status === "revoked") return null;
  return {
    id: doc.id,
    title: doc.title,
    kind: KIND_FOR_TYPE[doc.typeId],
    referenceNumber: doc.referenceNumber ?? undefined,
    entity: doc.entityId,
    issuedAt: doc.issuedAt ?? undefined,
    status: doc.status === "issued" ? "issued" : "draft",
  };
}

/** Full-page view of one document, outside the app shell. Has Download PDF and Print. */
export function printRoute(id: string): string {
  return `/documents-print/?id=${encodeURIComponent(id)}`;
}

/** The Hub with the issue sheet open on a draft. */
export function continueDraftRoute(id: string): string {
  return `${routes.documentHub}?issue=${encodeURIComponent(id)}`;
}

/** The Hub with the issue sheet open, for a new document (optionally for one person). */
export function issueRoute(personId?: string): string {
  return `${routes.documentHub}?issue=new${personId ? `&for=${encodeURIComponent(personId)}` : ""}`;
}

/** Full URL of the verify page for a reference number, for the QR code. Null outside the browser. */
export function verifyUrl(referenceNumber: string | null): string | null {
  if (!referenceNumber || typeof window === "undefined") return null;
  return new URL(routes.verify(referenceNumber), window.location.origin).toString();
}

/** What the letterhead template needs from a saved document. */
export function renderDataFor(doc: DocumentRecord): DocumentRenderData | null {
  if (!doc.entityId) return null;
  return {
    typeId: doc.typeId,
    typeName: doc.typeName,
    entityId: doc.entityId,
    personName: doc.person?.name ?? "",
    fields: doc.fields,
    referenceNumber: doc.referenceNumber,
    issuedAt: doc.issuedAt,
    signatory: doc.signatory,
    status: doc.status,
    verifyUrl: verifyUrl(doc.referenceNumber),
    revokedAt: doc.revokedAt,
  };
}
