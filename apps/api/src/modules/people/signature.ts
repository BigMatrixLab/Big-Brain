import { schema } from "@big-brain/db";
import type { MySignature } from "@big-brain/types";
import { signatureSetBody, signatureUploadBody } from "@big-brain/validation";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { unauthenticated } from "../../common/errors";
import { FILE_LIMITS, createUpload, getFile } from "../../common/files";
import { requireLevel } from "../../common/session";
import { parseFieldBody, bad } from "./service";

// A Superadmin's own signature image (docs/07-api, "Document signature"). Same upload flow as the photo:
// upload-url, PUT the bytes, POST /v1/files/:id/confirm, then PUT /v1/me/signature. Superadmins only.

export const routes = new Hono<AppEnv>();

const SIGNATURE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const SUPERADMIN_ONLY = "Only Superadmins have a signature.";
const TOO_BIG = "Choose a PNG, JPG or WebP signature under 1 MB.";

routes.get("/v1/me/signature", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const user = await c.var.db.select({ fileId: schema.users.signatureFileId }).from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  if (!user) unauthenticated();
  return c.json<MySignature>({ fileId: user.fileId });
});

routes.post("/v1/me/signature/upload-url", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const input = await parseFieldBody(c, signatureUploadBody);
  return c.json(await createUpload(c, viewer, { fileName: "signature", contentType: input.type, size: input.size, ownerModule: "signature" }));
});

routes.put("/v1/me/signature", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const { fileId } = await parseFieldBody(c, signatureSetBody);
  const db = c.var.db;
  const file = await getFile(db, fileId);
  // Must be this person's own finished signature upload, so nobody can point at someone else's file.
  if (!file || file.uploadedBy !== viewer.id || file.ownerModule !== "signature" || !file.confirmedAt) bad("signature", "The signature did not upload. Try again.");
  if (!SIGNATURE_TYPES.includes(file.contentType) || file.sizeBytes > FILE_LIMITS.signature!) bad("signature", TOO_BIG);
  await db.batch([
    db.update(schema.users).set({ signatureFileId: file.id, updatedAt: Date.now() }).where(eq(schema.users.id, viewer.id)),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "person.profile_edited",
      target: { type: "person", id: viewer.id, label: viewer.name },
      details: "Set their signature",
      metadata: { field: "signature", event: "people.signature_set", fileId: file.id },
    }),
  ]);
  return c.json<MySignature>({ fileId: file.id });
});

routes.delete("/v1/me/signature", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const db = c.var.db;
  // The file row is kept (nothing is hard-deleted); the profile just stops pointing at it.
  await db.batch([
    db.update(schema.users).set({ signatureFileId: null, updatedAt: Date.now() }).where(eq(schema.users.id, viewer.id)),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "person.profile_edited",
      target: { type: "person", id: viewer.id, label: viewer.name },
      details: "Removed their signature",
      metadata: { field: "signature", event: "people.signature_removed" },
    }),
  ]);
  return c.json<MySignature>({ fileId: null });
});
