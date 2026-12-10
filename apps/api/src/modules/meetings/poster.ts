import { schema } from "@big-brain/db";
import type { MeetingPoster } from "@big-brain/types";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { permissionsFor } from "./model";
import { forbidden } from "../../common/errors";
import { ProjectResolver, visibleMeeting } from "./service";
import type { MeetingRec } from "./types";

/*
 * A meeting's own waiting-room poster. One row per meeting, or per series for repeating meetings. Anyone who can see
 * the meeting reads it; the organizer, the project's Leads and Admins change it. The server only stores the text: the
 * browser shows it in a sandboxed frame with no scripts, so nothing in it can run.
 */

/** The storage key: a repeating meeting shares one poster across its occurrences. */
export function posterKey(rec: Pick<MeetingRec, "id" | "seriesId">): string {
  return rec.seriesId ?? rec.id;
}

async function open(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number, write: boolean) {
  const resolver = new ProjectResolver(c.var.db, viewer);
  const { rec } = await visibleMeeting(c.var.db, viewer, id, nowMs, resolver);
  if (write) {
    const project = rec.projectId ? await resolver.get(rec.projectId) : null;
    if (!permissionsFor(rec, viewer, project, nowMs).canEditNotes) forbidden("Only the organizer, the project's Leads and Admins can change the poster.");
  }
  return rec;
}

export async function getPoster(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number): Promise<MeetingPoster> {
  const rec = await open(c, viewer, id, nowMs, false);
  const row = await c.var.db.select().from(schema.meetingPosters).where(eq(schema.meetingPosters.meetingKey, posterKey(rec))).get();
  return { html: row?.html ?? null, updatedAt: row ? new Date(row.updatedAt).toISOString() : null };
}

export async function savePoster(c: Context<AppEnv>, viewer: Viewer, id: string, html: string, nowMs: number): Promise<MeetingPoster> {
  const rec = await open(c, viewer, id, nowMs, true);
  const key = posterKey(rec);
  await c.var.db
    .insert(schema.meetingPosters)
    .values({ meetingKey: key, html, updatedBy: viewer.id, updatedAt: nowMs })
    .onConflictDoUpdate({ target: schema.meetingPosters.meetingKey, set: { html, updatedBy: viewer.id, updatedAt: nowMs } });
  return { html, updatedAt: new Date(nowMs).toISOString() };
}

export async function removePoster(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number): Promise<void> {
  const rec = await open(c, viewer, id, nowMs, true);
  await c.var.db.delete(schema.meetingPosters).where(eq(schema.meetingPosters.meetingKey, posterKey(rec)));
}
