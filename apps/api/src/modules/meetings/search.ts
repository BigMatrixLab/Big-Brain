import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey, formatDayKey, homeRoutes } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { likeAny } from "../../common/like";

/**
 * Meetings the viewer may see, by title: Admins and Superadmins all, others the ones they organize or are invited
 * to, and those of their projects (the same rule as canSee in ./service.ts). A series is one result (its id opens
 * the next occurrence); cancelled meetings and ended series are left out. 2 queries.
 */
export async function searchMeetings(db: Db, viewer: Viewer, q: string, limit: number): Promise<SearchResult[]> {
  const m = schema.meetings;
  const s = schema.meetingSeries;
  const myProjects = sql`(select ${schema.projectMembers.projectId} from ${schema.projectMembers} where ${schema.projectMembers.userId} = ${viewer.id} and ${schema.projectMembers.removedAt} is null)`;
  const invited = sql`(select ${schema.meetingInvitees.meetingId} from ${schema.meetingInvitees} where ${schema.meetingInvitees.userId} = ${viewer.id})`;
  const admin = isAdmin(viewer);
  const single: SQL[] = [isNull(m.seriesId), isNull(m.cancelledAt), likeAny(q, m.title)];
  const series: SQL[] = [isNull(s.endedAt), likeAny(q, s.title)];
  if (!admin) {
    single.push(or(eq(m.organizerId, viewer.id), inArray(m.id, invited), inArray(m.projectId, myProjects)) as SQL);
    series.push(or(eq(s.organizerId, viewer.id), sql`instr(${s.inviteeIds}, ${`"${viewer.id}"`}) > 0`, inArray(s.projectId, myProjects)) as SQL);
  }
  const [singles, repeats] = await Promise.all([
    db.select({ id: m.id, title: m.title, at: m.startsAt }).from(m).where(and(...single)).orderBy(desc(m.startsAt)).limit(limit).all(),
    db.select({ id: s.id, title: s.title, at: s.firstStartsAt }).from(s).where(and(...series)).orderBy(desc(s.firstStartsAt)).limit(limit).all(),
  ]);
  return [...singles, ...repeats]
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map((r) => ({ kind: "meeting", id: r.id, title: r.title, subtitle: formatDayKey(dhakaDayKey(r.at)), href: homeRoutes.meeting(r.id) }));
}
