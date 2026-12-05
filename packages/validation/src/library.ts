import { z } from "zod";

// Validation schemas for the Document Hub library (docs/07-api/README.md, "Library").
// Defined here, not imported from ./index: index re-exports this file, and a cycle would leave them unset.
const entityId = z.enum(["solutions", "lab"]);
const idString = z.string().min(1).max(100);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
const optionalText = (label: string, max: number) =>
  z.string().trim().max(max, `Keep ${label} under ${max} characters.`).nullish().transform((v) => (v ? v : null));

export const libraryTag = z.string().trim().min(1).max(40, "Keep each tag under 40 characters.");

const fields = {
  title: z.string().trim().min(1, "Enter a title, such as NDA with Acme.").max(200, "Keep the title under 200 characters."),
  categoryId: idString,
  entityScope: entityId.nullable(),
  counterparty: optionalText("the counterparty", 200),
  projectId: idString.nullish(),
  opportunityId: idString.nullish(),
  signedOn: day.nullish(),
  expiresOn: day.nullish(),
  tags: z.array(libraryTag).max(20, "Use up to 20 tags.").optional(),
  notes: optionalText("the notes", 4000),
  confidential: z.boolean().optional(),
};

const expiryAfterSigning = (v: { signedOn?: string | null; expiresOn?: string | null }) => !v.signedOn || !v.expiresOn || v.expiresOn >= v.signedOn;
const expiryMessage = { message: "Pick an expiry date on or after the signed date.", path: ["expiresOn"] };

/** POST /v1/library */
export const createLibraryDocumentBody = z
  .object({ ...fields, fileId: idString, versionNote: optionalText("the note", 500) })
  .refine(expiryAfterSigning, expiryMessage);

/** PATCH /v1/library/:id: only the fields to change. */
export const updateLibraryDocumentBody = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Change at least one field.")
  .refine(expiryAfterSigning, expiryMessage);

/** POST /v1/library/:id/versions */
export const addLibraryVersionBody = z.object({ fileId: idString, note: optionalText("the note", 500) });

/** GET /v1/library */
export const libraryListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  category: idString.optional(),
  entity: z.enum(["solutions", "lab", "both"]).optional(),
  project: idString.optional(),
  tag: libraryTag.optional(),
  expiring: z.literal("30").transform(() => 30 as const).optional(),
  archived: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  cursor: z.string().max(200).optional(),
});

const categoryName = z.string().trim().min(1, "Enter a category name.").max(60, "Keep the name under 60 characters.");

/** POST /v1/library/categories */
export const createLibraryCategoryBody = z.object({ name: categoryName });

/** PATCH /v1/library/categories/:id */
export const updateLibraryCategoryBody = z
  .object({ name: categoryName.optional(), position: z.number().int().min(0).max(1000).optional(), retired: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, "Change at least one field.");
