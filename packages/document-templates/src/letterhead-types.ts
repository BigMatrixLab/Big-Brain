import type { DocumentFields, DocumentSignatory, DocumentTypeId, EntityId } from "@big-brain/types";

/** Everything an entity's letterhead needs. One object per entity in `src/<entity>/letterhead.ts`. */
export interface Letterhead {
  entityId: EntityId;
  /** "Big-Matrix Solutions". */
  legalName: string;
  /** "Solutions". */
  shortName: string;
  /** Letters in the mark until a logo exists: "BMS". */
  monogram: string;
  /** Solid amber tile, or an amber outline, so the two entities differ at a glance. */
  markStyle: "solid" | "outline";
  tagline: string;
  addressLines: string[];
  contactLine: string;
  /** True while the letterhead is a stand-in for the designed one. */
  placeholder: boolean;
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
  personName: string;
  fields: DocumentFields;
  /** Null for drafts: the page shows "Not issued". */
  referenceNumber: string | null;
  /** UTC timestamp of issue. Previews pass today. */
  issuedAt: string | null;
  signatory: DocumentSignatory | null;
  status: DocumentRenderStatus;
  /** Full URL of the verify page for this reference, encoded in the QR code. */
  verifyUrl: string | null;
  /** Shown under the watermark of a revoked document. */
  revokedAt?: string | null;
}
