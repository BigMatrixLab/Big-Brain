import { z } from "zod";

// Defined here, not imported from ./index: index re-exports this file, and a cycle would leave them unset.
const entityId = z.enum(["solutions", "lab"]);
const idString = z.string().min(1).max(100);

// Validation schemas for the documents module (docs/07-api/README.md, "Document Hub").

const fieldValue = z.union([z.string().max(4000), z.number().int().safe()]);
export const documentFields = z.record(z.string().max(60), fieldValue);

export const documentTypeId = z.string().min(1).max(60);
export const documentStatus = z.enum(["draft", "issued", "revoked"]);
export const uploadKind = z.enum(["cv", "nid", "certificate", "contract", "other"]);

/** POST /v1/documents: create a draft. Required fields are checked when it is issued. */
export const createDraftBody = z.object({
  typeId: documentTypeId,
  entityId: entityId.nullish(),
  personId: idString.nullish(),
  fields: documentFields.default({}),
});

/** PATCH /v1/documents/:id */
export const updateDraftBody = createDraftBody;

/** POST /v1/documents/:id/issue */
export const issueDocumentBody = z.object({ fields: documentFields.optional() });

/** POST /v1/documents/prefill */
export const prefillBody = z.object({ typeId: documentTypeId, entityId, personId: idString });

/** POST /v1/documents/:id/revoke */
export const revokeBody = z.object({
  reason: z.string().trim().min(10, "Say why in at least 10 characters, so the record explains it.").max(1000, "Keep the reason under 1,000 characters."),
});

/** GET /v1/documents?entity=&type=&personId=&status=&q= */
export const hubQuery = z.object({
  entity: z.enum(["all", "solutions", "lab"]).optional(),
  type: documentTypeId.optional(),
  personId: idString.optional(),
  status: documentStatus.optional(),
  q: z.string().max(200).optional(),
});

/** POST /v1/me/documents/uploads */
export const uploadDocumentBody = z.object({
  title: z.string().trim().min(1, "Give the file a name, such as CV or Signed contract.").max(120, "Keep the name under 120 characters."),
  kind: uploadKind,
  fileName: z.string().min(1).max(200),
  size: z.number().int().positive("Choose a file with content."),
  mimeType: z.string().max(120),
});

// ---------- The organised Hub ----------

const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const hubEntity = z.enum(["solutions", "lab", "both"]);
export const hubItemKind = z.enum(["issued", "upload", "library"]);
const tag = z.string().trim().min(1).max(40, "Keep a tag under 40 characters.");
const tags = z.array(tag).max(20, "Use at most 20 tags.");
const title = z.string().trim().min(1, "Give it a title.").max(160, "Keep the title under 160 characters.");
const note = z.string().trim().max(2000, "Keep the notes under 2,000 characters.");
const counterparty = z.string().trim().max(160, "Keep the name under 160 characters.");
const fileMeta = {
  fileName: z.string().min(1).max(200),
  size: z.number().int().positive("Choose a file with content.").max(25 * 1024 * 1024, "Choose a file of 25 MB or less."),
  mimeType: z.string().max(120),
};

/** GET /v1/hub/items */
export const hubItemsQuery = z.object({
  view: z.enum(["all", "drafts", "expiring", "confidential", "archived"]).optional(),
  categoryId: idString.optional(),
  entity: z.enum(["all", "solutions", "lab"]).optional(),
  personId: idString.optional(),
  projectId: idString.optional(),
  tag: z.string().max(40).optional(),
  kind: hubItemKind.optional(),
  status: documentStatus.optional(),
  q: z.string().max(200).optional(),
  sort: z.enum(["newest", "oldest", "title", "expiry"]).optional(),
  cursor: z.string().max(20).nullish(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** PATCH /v1/hub/items/:kind/:id */
export const hubItemPatch = z.object({
  title: title.optional(),
  categoryId: idString.optional(),
  entity: hubEntity.nullish(),
  personId: idString.nullish(),
  projectId: idString.nullish(),
  opportunityId: idString.nullish(),
  counterparty: counterparty.nullish(),
  signedOn: dayKey.nullish(),
  expiresOn: dayKey.nullish(),
  notes: note.nullish(),
  tags: tags.optional(),
  confidential: z.boolean().optional(),
  archived: z.boolean().optional(),
});

/** POST /v1/hub/bulk */
export const hubBulkBody = z.object({
  items: z.array(z.object({ kind: hubItemKind, id: idString })).min(1).max(200),
  categoryId: idString.optional(),
  addTags: tags.optional(),
  removeTags: tags.optional(),
  archived: z.boolean().optional(),
});

/** POST /v1/library */
export const libraryItemBody = z.object({
  title,
  categoryId: idString,
  entity: hubEntity,
  personId: idString.nullish(),
  projectId: idString.nullish(),
  opportunityId: idString.nullish(),
  counterparty: counterparty.nullish(),
  signedOn: dayKey.nullish(),
  expiresOn: dayKey.nullish(),
  notes: note.nullish(),
  tags: tags.optional(),
  confidential: z.boolean().optional(),
});

/** POST /v1/library/:id/files */
export const fileBody = z.object(fileMeta);

/** POST /v1/people/:id/files */
export const personFileBody = z.object({
  ...fileMeta,
  title,
  kind: uploadKind,
  categoryId: idString.optional(),
  entity: entityId.nullish(),
  projectId: idString.nullish(),
  expiresOn: dayKey.nullish(),
  notes: note.nullish(),
  tags: tags.optional(),
});

/** POST /v1/document-categories */
export const categoryBody = z.object({
  name: z.string().trim().min(1, "Name the category.").max(60, "Keep the name under 60 characters."),
  parentId: idString.nullish(),
});

/** PATCH /v1/document-categories/:id */
export const categoryPatch = z.object({
  name: z.string().trim().min(1, "Name the category.").max(60, "Keep the name under 60 characters.").optional(),
  position: z.number().int().min(0).max(1000).optional(),
  retired: z.boolean().optional(),
});
