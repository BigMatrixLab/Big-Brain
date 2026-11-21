import { dhakaDayKey } from "@big-brain/shared";
import type { DocumentFieldDef, DocumentFields, DocumentFieldValue, DocumentType, DocumentTypeId, EntityId, PersonStatus } from "@big-brain/types";
import { formatMonth } from "@big-brain/document-templates";

/** The steps of the issue flow, in order. */
export const ISSUE_STEPS = [
  { id: "type", label: "Type" },
  { id: "entity", label: "Entity" },
  { id: "person", label: "Person" },
  { id: "details", label: "Details" },
  { id: "preview", label: "Preview" },
] as const;

export type IssueStepId = (typeof ISSUE_STEPS)[number]["id"];

/** The steps shown: without Person when the flow opens for one person (their Documents tab or an invite). */
export function visibleSteps(personLocked: boolean): ReadonlyArray<(typeof ISSUE_STEPS)[number]> {
  return personLocked ? ISSUE_STEPS.filter((s) => s.id !== "person") : ISSUE_STEPS;
}

/** Issued from a person's Documents tab once they have joined (finance v2 plan, section 5). */
export const PROFILE_TYPE_IDS: readonly DocumentTypeId[] = [
  "experience-certificate",
  "salary-certificate",
  "employment-certificate",
  "internship-certificate",
  "noc",
  "release-letter",
];

/** Issued as a step of inviting someone, before they join. */
export const INVITE_TYPE_IDS: readonly DocumentTypeId[] = ["offer-letter", "appointment-letter"];

export interface IssuableOptions {
  /** The person the flow opened for. Undefined when the issuer still picks the person. */
  personStatus?: PersonStatus;
  superadmin: boolean;
  /** A saved draft's type stays available, whatever the rules above say. */
  keep?: DocumentTypeId | null;
}

/**
 * Types the issuer can pick here. Payslips come from Finance payroll, so never from this flow.
 * People who have not joined get offer and appointment letters; people who have joined get
 * certificates and letters. Salary certificates are for Superadmins.
 */
export function issuableTypes(types: DocumentType[], { personStatus, superadmin, keep }: IssuableOptions): DocumentType[] {
  const allowed = (id: DocumentTypeId): boolean => {
    if (id === "payslip") return false;
    if (id === "salary-certificate" && !superadmin) return false;
    if (personStatus === "invited") return INVITE_TYPE_IDS.includes(id);
    if (personStatus) return PROFILE_TYPE_IDS.includes(id);
    return true;
  };
  return types.filter((t) => t.id === keep || allowed(t.id));
}

export interface IssueDraft {
  typeId: DocumentType["id"] | null;
  entityId: EntityId | null;
  personId: string | null;
  fields: DocumentFields;
}

function isEmpty(value: DocumentFieldValue | undefined): boolean {
  return value === undefined || value === "" || (typeof value === "number" && Number.isNaN(value));
}

/** How to fix one field, or undefined when it is fine. Matches the API's checks. */
export function fieldError(def: DocumentFieldDef, value: DocumentFieldValue | undefined): string | undefined {
  if (isEmpty(value)) return def.required ? `Enter the ${def.label.toLowerCase()}.` : undefined;
  if (def.kind === "money" && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) {
    return `Enter the ${def.label.toLowerCase()} in taka, such as 45,000.`;
  }
  if (def.kind === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return `Choose a date for ${def.label.toLowerCase()}.`;
  if (def.kind === "month" && !/^\d{4}-\d{2}$/.test(String(value))) return "Choose the pay month.";
  if (def.kind === "longtext" && String(value).length > 600) return "Keep it under 600 characters so it fits on one page.";
  return undefined;
}

/** Problems per field id. Empty when the form can go to the preview. */
export function fieldErrors(type: DocumentType, fields: DocumentFields): Record<string, string> {
  const out: Record<string, string> = {};
  for (const def of type.fields) {
    const message = fieldError(def, fields[def.id]);
    if (message) out[def.id] = message;
  }
  return out;
}

/** Index of the first step that still needs something, so a reopened draft lands in the right place. */
export function firstIncompleteStep(draft: IssueDraft, type: DocumentType | undefined): number {
  if (!draft.typeId || !type) return 0;
  if (!draft.entityId) return 1;
  if (!draft.personId) return 2;
  if (Object.keys(fieldErrors(type, draft.fields)).length > 0) return 3;
  return 4;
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
  const out: DocumentFields = {};
  for (const def of type.fields) {
    const fromProfile = prefilled[def.id];
    const typed = current[def.id];
    if (fromProfile !== undefined && (def.prefilled || isEmpty(typed))) out[def.id] = fromProfile;
    else if (typed !== undefined) out[def.id] = typed;
  }
  return out;
}
