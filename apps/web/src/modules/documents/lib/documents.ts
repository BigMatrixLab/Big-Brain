import type { LucideIcon } from "lucide-react";
import { Building2, FlaskConical } from "lucide-react";
import type { DocumentRecord, DocumentTypeId, EntityId } from "@big-brain/types";
import type { DocumentItem, DocumentKind } from "@big-brain/ui";
import type { DocumentRenderData } from "@big-brain/document-templates";
import { routes } from "@/shared/nav/routes";

/** The DocumentList look for each type. Internship certificates share the certificate look. */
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

/** Print view route. Lives outside the app shell so it renders only the A4 page. */
export function printRoute(id: string, autoPrint = false): string {
  return `/documents-print/?id=${encodeURIComponent(id)}${autoPrint ? "&print=1" : ""}`;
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
    personName: doc.person?.name ?? "Person not chosen yet",
    fields: doc.fields,
    referenceNumber: doc.referenceNumber,
    issuedAt: doc.issuedAt,
    signatory: doc.signatory,
    status: doc.status,
    verifyUrl: verifyUrl(doc.referenceNumber),
    revokedAt: doc.revokedAt,
  };
}

/** Opens the print view in a new tab and asks the browser to print it, so people can save a PDF. */
export function openPrintView(id: string): void {
  window.open(printRoute(id, true), "_blank", "noopener");
}
