import { schema } from "@big-brain/db";
import { and, inArray, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import type { Viewer } from "../../common/session";
import type { ClipRow } from "./service";

/**
 * Soft deletes clips and removes their video and poster objects from R2 at once (the 1 GB limit needs the space).
 * One select for the file keys, one D1 batch (the update plus one audit row per clip that is not the
 * remover's own), one R2 delete call for all keys. The files rows stay (nothing is hard-deleted).
 * Keep `rows` to BULK_LIMIT or fewer: that keeps a call inside 50 D1 queries and 50 subrequests.
 */
export async function removeClipRows(c: Context<AppEnv>, viewer: Viewer, rows: ClipRow[]): Promise<void> {
  if (rows.length === 0) return;
  const db = c.var.db;
  const now = Date.now();
  const fileIds = rows.flatMap((r) => (r.posterFileId ? [r.videoFileId, r.posterFileId] : [r.videoFileId]));
  const files = await db.select({ r2Key: schema.files.r2Key }).from(schema.files).where(inArray(schema.files.id, fileIds)).all();
  const audits = rows
    .filter((r) => r.system || r.ownerId !== viewer.id)
    .map((r) =>
      auditInsert(db, c, {
        actorId: viewer.id,
        action: "clip.deleted",
        target: { type: "clip", id: r.id, label: r.title },
        details: r.system ? "Deleted a system clip" : "Deleted someone else's clip",
        metadata: { ownerId: r.ownerId, system: r.system, sizeBytes: r.sizeBytes },
      }),
    );
  await db.batch([
    db
      .update(schema.clips)
      .set({ deletedAt: now, deletedBy: viewer.id, updatedAt: now })
      .where(and(inArray(schema.clips.id, rows.map((r) => r.id)), isNull(schema.clips.deletedAt))),
    ...audits,
  ]);
  // One R2 call deletes many keys, so this is one subrequest however many clips there are.
  if (files.length > 0) await c.env.FILES.delete(files.map((f) => f.r2Key));
}

/** Clips handled per call of the bulk route (D1 queries: 2 selects, 1 batch of up to 26 statements). */
export const BULK_LIMIT = 25;
