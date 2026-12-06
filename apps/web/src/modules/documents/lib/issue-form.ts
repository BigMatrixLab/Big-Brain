import { dhakaDayKey } from "@big-brain/shared";
import type { DocumentFieldDef, DocumentFields, DocumentFieldValue, DocumentType, EntityId } from "@big-brain/types";
import { formatMonth } from "@big-brain/document-templates";
import { validateDocumentFields } from "@big-brain/api-client/modules/documents";

/** The steps of the issue sheet, in order: type, entity and person together, then the document as an edit form, then preview. */
export const ISSUE_STEPS = [
  { id: "setup", label: "What and for whom" },
  { id: "details", label: "Edit the document" },
  { id: "preview", label: "Preview" },
] as const;

/** Issued to someone in Big Brain (letters, payslips, requisitions), or to a party named in a field (vouchers, invoices). */
export function needsPerson(type: DocumentType | undefined): boolean {
  return type?.subject !== "none";
}

export type IssueStepId = (typeof ISSUE_STEPS)[number]["id"];

export interface IssueDraft {
  typeId: DocumentType["id"] | null;
  entityId: EntityId | null;
  personId: string | null;
  fields: DocumentFields;
}

function isEmpty(value: DocumentFieldValue | undefined): boolean {
  return value === undefined || value === "" || (typeof value === "number" && Number.isNaN(value));
}

/** How to fix one field, or undefined when it is fine. Same checks as the API. */
export function fieldError(def: DocumentFieldDef, value: DocumentFieldValue | undefined): string | undefined {
  const fields: DocumentFields = value === undefined ? {} : { [def.id]: value };
  return validateDocumentFields({ id: "offer-letter", name: "", description: "", department: "HR", subject: "person", entityIds: [], fields: [def] }, fields)[def.id];
}

/** Problems by field id (and by `t:` key for text that is too long). Empty when the document can be previewed. */
export function fieldErrors(type: DocumentType, fields: DocumentFields): Record<string, string> {
  return validateDocumentFields(type, fields);
}

/** Index of the first step that still needs something, so a reopened draft lands in the right place. */
export function firstIncompleteStep(draft: IssueDraft, type: DocumentType | undefined): number {
  if (!draft.typeId || !type || !draft.entityId || (needsPerson(type) && !draft.personId)) return 0;
  if (Object.keys(fieldErrors(type, draft.fields)).length > 0) return 1;
  return 2;
}

/** Pay months to choose from: this month (Dhaka) and the eleven before it, newest first. */
export function monthOptions(now: Date | number = Date.now(), count = 12): { value: string; label: string }[] {
  const [y, m] = dhakaDayKey(now).split("-").map(Number) as [number, number];
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const index = y * 12 + (m - 1) - i;
    const value = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
    out.push({ value, label: formatMonth(value) });
  }
  return out;
}

/**
 * Applies prefilled values from the API. Values the issuer typed for fields
 * that are not prefilled stay; prefilled fields take the person's current data.
 */
export function mergePrefill(type: DocumentType, current: DocumentFields, prefilled: DocumentFields): DocumentFields {
  // The issuer's own wording and page options stay as they are.
  const out: DocumentFields = Object.fromEntries(Object.entries(current).filter(([k]) => k.startsWith("t:") || k.startsWith("o:")));
  for (const def of type.fields) {
    const fromProfile = prefilled[def.id];
    const typed = current[def.id];
    if (fromProfile !== undefined && (def.prefilled || isEmpty(typed))) out[def.id] = fromProfile;
    else if (typed !== undefined) out[def.id] = typed;
  }
  return out;
}
