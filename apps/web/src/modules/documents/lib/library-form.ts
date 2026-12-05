import type { EntityId, LibraryDocument, LibraryDocumentFields } from "@big-brain/types";
import { createLibraryCategoryBody, createLibraryDocumentBody } from "./library-validation";
import { parseTags } from "./library";

/** The entity choice in the form. "both" is stored as null (Company and Lab). */
export type EntityChoice = EntityId | "both";

/** Everything the add and edit forms hold, as the text people typed. */
export interface LibraryFormState {
  title: string;
  categoryId: string;
  entity: EntityChoice;
  counterparty: string;
  projectId: string;
  opportunityId: string;
  signedOn: string;
  expiresOn: string;
  /** Comma separated. */
  tagsText: string;
  notes: string;
  confidential: boolean;
  /** Note on version 1 (add only). */
  versionNote: string;
}

export type LibraryFormField = keyof LibraryFormState;
export type LibraryFormErrors = Partial<Record<LibraryFormField, string>>;

export const EMPTY_LIBRARY_FORM: LibraryFormState = {
  title: "",
  categoryId: "",
  entity: "both",
  counterparty: "",
  projectId: "",
  opportunityId: "",
  signedOn: "",
  expiresOn: "",
  tagsText: "",
  notes: "",
  confidential: false,
  versionNote: "",
};

export function formFromDocument(doc: LibraryDocument): LibraryFormState {
  return {
    title: doc.title,
    categoryId: doc.category.id,
    entity: doc.entityScope ?? "both",
    counterparty: doc.counterparty ?? "",
    projectId: doc.project?.id ?? "",
    opportunityId: doc.opportunity?.id ?? "",
    signedOn: doc.signedOn ?? "",
    expiresOn: doc.expiresOn ?? "",
    tagsText: doc.tags.join(", "),
    notes: doc.notes ?? "",
    confidential: doc.confidential,
    versionNote: "",
  };
}

/** The form as API fields: blanks become null, tags are split. */
export function toFields(form: LibraryFormState): LibraryDocumentFields {
  const blank = (value: string) => (value.trim() === "" ? null : value.trim());
  return {
    title: form.title.trim(),
    categoryId: form.categoryId,
    entityScope: form.entity === "both" ? null : form.entity,
    counterparty: blank(form.counterparty),
    projectId: blank(form.projectId),
    opportunityId: blank(form.opportunityId),
    signedOn: blank(form.signedOn),
    expiresOn: blank(form.expiresOn),
    tags: parseTags(form.tagsText),
    notes: blank(form.notes),
    confidential: form.confidential,
  };
}

const PATH_TO_FIELD: Record<string, LibraryFormField> = {
  title: "title",
  categoryId: "categoryId",
  entityScope: "entity",
  counterparty: "counterparty",
  projectId: "projectId",
  opportunityId: "opportunityId",
  signedOn: "signedOn",
  expiresOn: "expiresOn",
  tags: "tagsText",
  notes: "notes",
  versionNote: "versionNote",
};

/**
 * Checks the form with the same Zod schema the API uses (createLibraryDocumentBody), so the
 * messages match. Returns one message per field; an empty object means the form is valid.
 */
export function validateLibraryForm(form: LibraryFormState): LibraryFormErrors {
  const errors: LibraryFormErrors = {};
  if (form.categoryId === "") errors.categoryId = "Choose a category, such as Contract.";
  const result = createLibraryDocumentBody.safeParse({
    ...toFields(form),
    // The file is uploaded just before the request; the schema only needs a placeholder here.
    fileId: "pending",
    versionNote: form.versionNote.trim() === "" ? null : form.versionNote.trim(),
  });
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = typeof issue.path[0] === "string" ? issue.path[0] : "";
      const field = PATH_TO_FIELD[key];
      if (field && !errors[field]) errors[field] = issue.message;
    }
  }
  return errors;
}

/** The message for one field, for blur validation. */
export function validateLibraryField(form: LibraryFormState, field: LibraryFormField): string | undefined {
  return validateLibraryForm(form)[field];
}

/** Only the fields that differ from `before`, for PATCH. Empty when nothing changed. */
export function changedFields(before: LibraryFormState, after: LibraryFormState): Partial<LibraryDocumentFields> {
  const a = toFields(before);
  const b = toFields(after);
  const changed: Partial<LibraryDocumentFields> = {};
  for (const key of Object.keys(b) as Array<keyof LibraryDocumentFields>) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) (changed as Record<string, unknown>)[key] = b[key];
  }
  return changed;
}

/** A category name for add or rename: the API's rules, and no repeat of another category's name. */
export function validateCategoryName(name: string, others: readonly string[]): string | undefined {
  const result = createLibraryCategoryBody.safeParse({ name });
  if (!result.success) return result.error.issues[0]?.message ?? "Enter a category name.";
  const taken = others.some((other) => other.trim().toLowerCase() === result.data.name.toLowerCase());
  return taken ? "That name is already used. Pick a name no other category uses." : undefined;
}
