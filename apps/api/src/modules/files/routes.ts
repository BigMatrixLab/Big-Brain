import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../env";
import { notFound } from "../../common/errors";
import { canReadFile, contentDisposition, createUpload, downloadUrl, getFile, verifyBlobSignature } from "../../common/files";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { assertClipRoom } from "../clips/quota";

// Shared file routes (docs/07-api, "Conventions: Files").

const uploadSchema = z.object({
  fileName: z.string().min(1).max(200),
  contentType: z.string().max(120).default("application/octet-stream"),
  size: z.number().int().positive(),
  ownerModule: z.enum(["card", "chat", "expense", "fund", "fund_call", "document", "person_file", "leave", "clip", "clip_poster", "note"]),
});

export const routes = new Hono<AppEnv>();

routes.post("/v1/files/upload-url", async (c) => {
  const viewer = requireViewer(c);
  const input = await parseBody(c, uploadSchema);
  if (input.ownerModule === "clip") await assertClipRoom(c, viewer, input.size);
  return c.json(await createUpload(c, viewer, input));
});

routes.post("/v1/files/:id/confirm", async (c) => {
  const viewer = requireViewer(c);
  const file = await getFile(c.var.db, c.req.param("id"));
  if (!file || file.uploadedBy !== viewer.id) notFound("That file");
  const object = await c.env.FILES.head(file.r2Key);
  if (!object) notFound("The uploaded file");
  await c.var.db.update(schema.files).set({ confirmedAt: Date.now(), sizeBytes: object.size }).where(eq(schema.files.id, file.id));
  return c.json({ id: file.id, filename: file.filename, contentType: file.contentType, size: object.size });
});

routes.get("/v1/files/:id/url", async (c) => {
  const viewer = requireViewer(c);
  const file = await getFile(c.var.db, c.req.param("id"));
  if (!file || !(await canReadFile(c, viewer, file))) notFound("That file");
  return c.json(await downloadUrl(c, file.id));
});

/** Upload target for a signed URL. The signature is the permission. */
routes.put("/v1/files/:id/blob", async (c) => {
  const id = c.req.param("id");
  if (!(await verifyBlobSignature(c.env, "put", id, c.req.query("exp"), c.req.query("sig")))) notFound("That upload link");
  const file = await getFile(c.var.db, id);
  if (!file || file.confirmedAt) notFound("That upload link");
  const body = c.req.raw.body;
  if (!body) notFound("The file");
  const object = await c.env.FILES.put(file.r2Key, body, { httpMetadata: { contentType: file.contentType } });
  await c.var.db.update(schema.files).set({ confirmedAt: Date.now(), sizeBytes: object.size }).where(eq(schema.files.id, id));
  return c.json({ id, size: object.size });
});

/** Download target for a signed URL. `download=1` (set by the URL endpoints) saves the file instead of showing it. */
routes.get("/v1/files/:id/blob", async (c) => {
  const id = c.req.param("id");
  if (!(await verifyBlobSignature(c.env, "get", id, c.req.query("exp"), c.req.query("sig")))) notFound("That download link");
  const file = await getFile(c.var.db, id);
  if (!file) notFound("That file");
  const object = await c.env.FILES.get(file.r2Key);
  if (!object) notFound("That file");
  return new Response(object.body, {
    headers: {
      "content-type": file.contentType,
      "content-disposition": contentDisposition(c.req.query("download") === "1" ? "attachment" : "inline", file.filename),
      "cache-control": "private, max-age=300",
    },
  });
});

/** Profile photos: any signed-in person may see them. */
routes.get("/v1/people/:id/avatar", async (c) => {
  requireViewer(c, { allowMissingTwoFactor: true });
  const user = await c.var.db.select({ avatarFileId: schema.users.avatarFileId }).from(schema.users).where(eq(schema.users.id, c.req.param("id"))).get();
  if (!user?.avatarFileId) notFound("That photo");
  const file = await getFile(c.var.db, user.avatarFileId);
  const object = file ? await c.env.FILES.get(file.r2Key) : null;
  if (!file || !object) notFound("That photo");
  return new Response(object.body, { headers: { "content-type": file.contentType, "cache-control": "private, max-age=86400" } });
});
