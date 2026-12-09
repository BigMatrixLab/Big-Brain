import { schema, type Db } from "@big-brain/db";
import type { Clip, ClipUsage } from "@big-brain/types";
import { CLIP_PERSON_LIMIT_BYTES, CLIP_TOTAL_LIMIT_BYTES } from "@big-brain/types";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { PersonRef } from "@big-brain/types";
import { isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";

export type ClipRow = typeof schema.clips.$inferSelect;

/** May this person rename, change visibility of and delete the clip? Owner or Superadmin; a system clip only a Superadmin. */
export function canManageClip(viewer: Pick<Viewer, "id" | "level">, clip: Pick<ClipRow, "ownerId" | "system">): boolean {
  if (isSuperadmin(viewer)) return true;
  return !clip.system && clip.ownerId === viewer.id;
}

export function toClip(row: ClipRow, viewer: Pick<Viewer, "id" | "level">, owner: PersonRef | null): Clip {
  return {
    id: row.id,
    title: row.title,
    system: row.system,
    owner: row.system ? null : owner,
    visibility: row.visibility === "private" ? "private" : "public",
    sizeBytes: row.sizeBytes,
    durationMs: row.durationMs,
    width: row.width,
    height: row.height,
    createdAt: new Date(row.createdAt).toISOString(),
    mine: !row.system && row.ownerId === viewer.id,
    canManage: canManageClip(viewer, row),
  };
}

/** Active bytes the viewer holds and everyone holds. System and deleted clips are not counted. One query. */
export async function clipUsage(db: Db, viewerId: string): Promise<ClipUsage> {
  const row = await db
    .select({
      mine: sql<number>`coalesce(sum(case when ${schema.clips.ownerId} = ${viewerId} then ${schema.clips.sizeBytes} else 0 end), 0)`,
      total: sql<number>`coalesce(sum(${schema.clips.sizeBytes}), 0)`,
    })
    .from(schema.clips)
    .where(and(isNull(schema.clips.deletedAt), eq(schema.clips.system, false)))
    .get();
  return { mineBytes: Number(row?.mine ?? 0), mineLimitBytes: CLIP_PERSON_LIMIT_BYTES, totalBytes: Number(row?.total ?? 0), totalLimitBytes: CLIP_TOTAL_LIMIT_BYTES };
}

/**
 * Sets `media.removed` on clip messages whose clip was deleted after it was sent, so the client shows
 * "This clip was removed." One query, and none when the page has no clip messages.
 */
export async function markRemovedClips<T extends { media: { kind: string; clipId?: string; removed?: boolean } | null }>(db: Db, records: T[]): Promise<T[]> {
  const ids = [...new Set(records.flatMap((r) => (r.media?.kind === "clip" && r.media.clipId ? [r.media.clipId] : [])))];
  if (ids.length === 0) return records;
  const live = new Set((await db.select({ id: schema.clips.id }).from(schema.clips).where(and(inArray(schema.clips.id, ids.slice(0, 90)), isNull(schema.clips.deletedAt))).all()).map((r) => r.id));
  for (const r of records) if (r.media?.kind === "clip" && r.media.clipId && ids.slice(0, 90).includes(r.media.clipId) && !live.has(r.media.clipId)) r.media = { ...r.media, removed: true };
  return records;
}
