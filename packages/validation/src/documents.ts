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
