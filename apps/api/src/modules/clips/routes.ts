import { schema } from "@big-brain/db";
import type { Clip, ClipLibrary, ClipPlayback } from "@big-brain/types";
import { CLIP_MAX_FILE_BYTES, CLIP_POSTER_MAX_BYTES } from "@big-brain/types";
import { clipListQuery, createClipBody, removeClipsBody, updateClipBody } from "@big-brain/validation";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { forbidden, HttpError, invalid } from "../../common/errors";
import { downloadUrl, getFile } from "../../common/files";
import { isSuperadmin } from "../../common/permissions";
import { apiOrigin, loadPersonRefs } from "../../common/people";
import { requireLevel, requireViewer, type Viewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import { newId } from "../../lib/ids";
import "./files";
import { assertRoom } from "./quota";
import { BULK_LIMIT, removeClipRows } from "./remove";
import { canManageClip, clipUsage, toClip, type ClipRow } from "./service";

/** Clips routes (docs/07-api, "Clips"). Mounted under /api. */
export const routes = new Hono<AppEnv>();

const LIST_LIMIT = 500;
const REMOVED = "This clip was removed.";

async function findClip(c: Context<AppEnv>, id: string): Promise<ClipRow> {
  const row = await c.var.db.select().from(schema.clips).where(and(eq(schema.clips.id, id), isNull(schema.clips.deletedAt))).get();
  if (!row) throw new HttpError("not_found", REMOVED, 404);
  return row;
}

async function oneClip(c: Context<AppEnv>, viewer: Viewer, row: ClipRow): Promise<Clip> {
  const refs = row.ownerId ? await loadPersonRefs(c.var.db, apiOrigin(c), [row.ownerId]) : new Map();
  return toClip(row, viewer, row.ownerId ? (refs.get(row.ownerId) ?? null) : null);
}

routes.get("/v1/clips", async (c) => {
  const viewer = requireViewer(c);
  const { tab, q } = parseQuery(c, clipListQuery);
  const db = c.var.db;
  const live = isNull(schema.clips.deletedAt);
  const scope =
    tab === "mine"
      ? and(eq(schema.clips.ownerId, viewer.id), eq(schema.clips.system, false))
      : isSuperadmin(viewer)
        ? undefined
        : or(eq(schema.clips.system, true), eq(schema.clips.visibility, "public"), eq(schema.clips.ownerId, viewer.id));
  const search = q ? sql`${schema.clips.title} LIKE ${`%${q.replace(/[\\%_]/g, "\\$&")}%`} ESCAPE '\\'` : undefined;
  const rows = await db.select().from(schema.clips).where(and(live, scope, search)).orderBy(desc(schema.clips.createdAt), desc(schema.clips.id)).limit(LIST_LIMIT).all();
  const [usage, refs] = await Promise.all([clipUsage(db, viewer.id), loadPersonRefs(db, apiOrigin(c), rows.flatMap((r) => (r.ownerId ? [r.ownerId] : [])))]);
  const clips = rows.map((r) => toClip(r, viewer, r.ownerId ? (refs.get(r.ownerId) ?? null) : null));
  return c.json<ClipLibrary>({ clips, usage });
});

/** The viewer's own finished upload of the right kind, type and size, not already used by a clip. */
async function ownUpload(c: Context<AppEnv>, viewer: Viewer, fileId: string, field: string, module: "clip" | "clip_poster") {
  const file = await getFile(c.var.db, fileId);
  const label = module === "clip" ? "video" : "poster";
  if (!file || file.uploadedBy !== viewer.id || file.ownerModule !== module || !file.confirmedAt) invalid(`The ${label} did not upload. Try again.`, { [field]: `The ${label} did not upload. Try again.` });
  const allowed = module === "clip" ? ["video/mp4"] : ["image/jpeg", "image/webp"];
  const max = module === "clip" ? CLIP_MAX_FILE_BYTES : CLIP_POSTER_MAX_BYTES;
  if (!allowed.includes(file.contentType) || file.sizeBytes > max) invalid(module === "clip" ? "Choose an MP4 video up to 15 MB." : "The poster must be a JPEG or WebP picture up to 300 KB.", { [field]: "Choose another file." });
  const column = module === "clip" ? schema.clips.videoFileId : schema.clips.posterFileId;
  const used = await c.var.db.select({ id: schema.clips.id }).from(schema.clips).where(eq(column, file.id)).get();
  if (used) invalid(`That ${label} is already used by a clip. Upload it again.`, { [field]: "Upload the file again." });
  return file;
}

routes.post("/v1/clips", async (c) => {
  const viewer = requireViewer(c);
  const input = await parseBody(c, createClipBody);
  if (input.system && !isSuperadmin(viewer)) forbidden("Only Superadmins can add system clips.");
  const db = c.var.db;
  const video = await ownUpload(c, viewer, input.videoFileId, "videoFileId", "clip");
  const poster = input.posterFileId ? await ownUpload(c, viewer, input.posterFileId, "posterFileId", "clip_poster") : null;
  // The size is the stored file's, never the browser's.
  if (!input.system) assertRoom(await clipUsage(db, viewer.id), video.sizeBytes);
  const now = Date.now();
  const row: ClipRow = {
    id: newId("clp", now),
    title: input.title,
    ownerId: input.system ? null : viewer.id,
    system: input.system === true,
    visibility: input.visibility,
    videoFileId: video.id,
    posterFileId: poster?.id ?? null,
    sizeBytes: video.sizeBytes,
    durationMs: input.durationMs,
    width: input.width ?? null,
    height: input.height ?? null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deletedBy: null,
  };
  await db.insert(schema.clips).values(row);
  return c.json(await oneClip(c, viewer, row), 201);
});

routes.patch("/v1/clips/:id", async (c) => {
  const viewer = requireViewer(c);
  const input = await parseBody(c, updateClipBody);
  const row = await findClip(c, c.req.param("id"));
  if (!canManageClip(viewer, row)) forbidden("Only the owner or a Superadmin can change this clip.");
  const next = { ...(input.title !== undefined ? { title: input.title } : {}), ...(input.visibility !== undefined ? { visibility: input.visibility } : {}), updatedAt: Date.now() };
  await c.var.db.update(schema.clips).set(next).where(and(eq(schema.clips.id, row.id), isNull(schema.clips.deletedAt)));
  return c.json(await oneClip(c, viewer, { ...row, ...next }));
});

routes.delete("/v1/clips/:id", async (c) => {
  const viewer = requireViewer(c);
  const row = await findClip(c, c.req.param("id"));
  if (!canManageClip(viewer, row)) forbidden("Only the owner or a Superadmin can delete this clip.");
  await removeClipRows(c, viewer, [row]);
  return c.body(null, 204);
});

/**
 * Superadmin bulk delete. A call handles at most BULK_LIMIT (25) clips so it stays inside 50 D1 queries and
 * 50 subrequests; `remaining` lists the ids not yet handled, so the client calls again with them until it is empty.
 * Unknown or already deleted ids are skipped and are not remaining.
 */
routes.post("/v1/clips/remove", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can delete many clips at once.");
  const { ids } = await parseBody(c, removeClipsBody);
  const unique = [...new Set(ids)];
  const batch = unique.slice(0, BULK_LIMIT);
  const remaining = unique.slice(BULK_LIMIT);
  const rows = await c.var.db.select().from(schema.clips).where(and(inArray(schema.clips.id, batch), isNull(schema.clips.deletedAt))).all();
  await removeClipRows(c, viewer, rows);
  return c.json({ removed: rows.length, remaining });
});

routes.get("/v1/clips/:id/play", async (c) => {
  requireViewer(c);
  const row = await findClip(c, c.req.param("id"));
  const [video, poster] = await Promise.all([downloadUrl(c, row.videoFileId, { download: false }), row.posterFileId ? downloadUrl(c, row.posterFileId, { download: false }) : null]);
  return c.json<ClipPlayback>({ videoUrl: video.url, posterUrl: poster?.url ?? null, durationMs: row.durationMs });
});
