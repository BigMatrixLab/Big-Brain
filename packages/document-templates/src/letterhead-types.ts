import type { DocumentFields, DocumentSignatory, DocumentTypeId, EntityId } from "@big-brain/types";

/** Everything an entity's letterhead needs. One object per entity in `src/<entity>/letterhead.ts`. */
export interface Letterhead {
  entityId: EntityId;
  /** The name used in the text of documents: "Big-Matrix Solutions Ltd.". */
  legalName: string;
  /** "Company". */
  shortName: string;
  /** Letters for the small mark on app screens (the verify page): "BMS". */
  monogram: string;
  /** Solid tile or outline on app screens, so the two entities differ at a glance. */
  markStyle: "solid" | "outline";
  logo: { src: string; alt: string };
  /** Two lines, right-aligned in the header next to a pin icon. */
  addressLines: [string, string];
  phone: string;
  email: string;
  web: string;
  /** Left side of the footer line: "Big-Matrix Solutions Ltd.". */
  footerName: string;
  /** Brand colour for the icons, the rule accent and the first part of the bottom band. */
  accent: string;
  /** Dark second part of the bottom band. */
  bandDark: string;
  /** Lab only: the North South University seal, shown in the footer unless `o:nsuSeal` is 0. */
  partnerSeal?: { src: string; alt: string };
}

/**
 * How the page is marked. `preview` is the issue flow's last step: the final
 * look with the reference number the document is expected to get.
 */
export type DocumentRenderStatus = "preview" | "draft" | "issued" | "revoked";

/** The data a document page renders. Built from a DocumentRecord, or from the issue form before issuing. */
export interface DocumentRenderData {
  typeId: DocumentTypeId;
  /** "Salary certificate". */
  typeName: string;
  entityId: EntityId;
  /** The person it is issued to. Empty for documents not tied to a person (vouchers, invoices). */
  personName: string;
  /** Field values, the issuer's own wording (`t:` keys) and page options (`o:` keys). */
  fields: DocumentFields;
  /** Null for drafts: the page shows "Not issued". */
  referenceNumber: string | null;
  /** UTC timestamp of issue. Previews pass null and show today. */
  issuedAt: string | null;
  /** `signatureUrl` is a ready-to-use same-origin or data URL resolved by the web app. */
  signatory: (DocumentSignatory & { signatureUrl?: string | null }) | null;
  status: DocumentRenderStatus;
  /** Full URL of the verify page for this reference, encoded in the QR code. */
  verifyUrl: string | null;
  /** Shown under the watermark of a revoked document. */
  revokedAt?: string | null;
}
