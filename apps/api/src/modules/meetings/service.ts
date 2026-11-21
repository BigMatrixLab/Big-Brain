import type { Db } from "@big-brain/db";
import type {
  EntityId,
  Meeting,
  MeetingBusyQuery,
  MeetingConflict,
  MeetingListQuery,
  MeetingPlanningOptions,
  MeetingSummary,
} from "@big-brain/types";
import type { Context } from "hono";
import { forbidden, invalid } from "../../common/errors";
import { apiOrigin, loadPeople, loadPersonRefs } from "../../common/people";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { findMeeting, loadWindow } from "./load";
import { isInvited, personIdsOf, toMeeting, toSummary, type Lookups } from "./model";
import { memberIdsOf, ProjectResolver, visibleProjects } from "./projects";
import { dhakaWeekBounds, EXPAND_MS, findConflicts } from "./recurrence";
import type { MeetingRec, SeriesRow } from "./types";

export { ProjectResolver };

/** Person refs, project refs and series for a set of meetings (2 queries plus one lookup per project). */
export async function lookupsFor(db: Db, origin: string, recs: readonly MeetingRec[], series: Map<string, SeriesRow>, resolver: ProjectResolver): Promise<Lookups> {
  const refs = await loadPersonRefs(db, origin, personIdsOf(recs));
  const projects = new Map<string, Awaited<ReturnType<ProjectResolver["get"]>>>();
  for (const id of new Set(recs.map((r) => r.projectId).filter((p): p is string => p !== null))) projects.set(id, await resolver.get(id));
  return { refs, projects, series };
}

/** May the viewer see this meeting: invitees, project members and Admins. */
export async function canSee(rec: MeetingRec, viewer: Viewer, resolver: ProjectResolver): Promise<boolean> {
  if (isAdmin(viewer) || isInvited(rec, viewer.id)) return true;
  return rec.projectId ? Boolean((await resolver.get(rec.projectId))?.isMember) : false;
}

/** A meeting the viewer may see (possibly an occurrence not stored yet), or not_found / forbidden. */
export async function visibleMeeting(db: Db, viewer: Viewer, id: string, nowMs: number, resolver: ProjectResolver) {
  const found = await findMeeting(db, id, nowMs);
  if (!(await canSee(found.rec, viewer, resolver))) forbidden("This meeting is only open to its invitees and project members.");
  return found;
}

export async function getMeeting(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number): Promise<Meeting> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  const { rec, series } = await visibleMeeting(db, viewer, id, nowMs, resolver);
  const lk = await lookupsFor(db, apiOrigin(c), [rec], series ? new Map([[series.id, series]]) : new Map(), resolver);
  return toMeeting(rec, viewer, lk, nowMs);
}

const byStart = (direction: 1 | -1) => (a: MeetingRec, b: MeetingRec) => direction * (a.start - b.start) || a.title.localeCompare(b.title);

function windowFor(query: MeetingListQuery, nowMs: number): { from: number; to: number } {
  if (query.from || query.to) {
    return { from: query.from ? Date.parse(query.from) : nowMs - EXPAND_MS, to: query.to ? Date.parse(query.to) : nowMs + EXPAND_MS };
  }
  if (query.range === "past") return { from: nowMs - EXPAND_MS, to: nowMs };
  if (query.range === "week") {
    const week = dhakaWeekBounds(nowMs);
    return { from: week.start, to: week.end };
  }
  return { from: nowMs, to: nowMs + EXPAND_MS };
}

/** GET /me/meetings and /projects/:id/meetings. */
export async function listMeetings(c: Context<AppEnv>, viewer: Viewer, query: MeetingListQuery, projectId: string | undefined, nowMs: number): Promise<MeetingSummary[]> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  if (projectId) await resolver.access(projectId);
  const { from, to } = windowFor(query, nowMs);
  const loaded = await loadWindow(db, from, to, projectId ? { projectId } : { personId: viewer.id });
  let recs = loaded.recs;
  if (query.entity && query.entity !== "all" && isAdmin(viewer)) recs = recs.filter((r) => r.entityId === null || r.entityId === query.entity);
  const explicit = Boolean(query.from || query.to);
  if (!explicit && query.range === "past") recs = recs.filter((r) => r.end <= nowMs).sort(byStart(-1));
  else {
    if (!explicit && (query.range ?? "upcoming") === "upcoming") recs = recs.filter((r) => r.end > nowMs);
    recs.sort(byStart(1));
  }
  const lk = await lookupsFor(db, apiOrigin(c), recs, loaded.series, resolver);
  return recs.map((r) => toSummary(r, viewer, lk));
}

/** Dashboards: the viewer's meetings (organizer or invited) overlapping [fromMs, toMs), soonest first. */
export async function meetingsForViewer(db: Db, viewer: Viewer, fromMs: number, toMs: number, options: { origin?: string } = {}): Promise<MeetingSummary[]> {
  const resolver = new ProjectResolver(db, viewer);
  const loaded = await loadWindow(db, fromMs, toMs, { personId: viewer.id });
  const recs = loaded.recs.sort(byStart(1));
  const lk = await lookupsFor(db, options.origin ?? "", recs, loaded.series, resolver);
  return recs.map((r) => toSummary(r, viewer, lk));
}

/**
 * Dashboards: every meeting overlapping [fromMs, toMs), for the company or one entity
 * (meetings for both entities always match). Admin views only; pass `viewer` to fill isInvited.
 */
export async function meetingsInRange(db: Db, fromMs: number, toMs: number, entity?: "all" | EntityId, viewer?: Viewer, options: { origin?: string } = {}): Promise<MeetingSummary[]> {
  const loaded = await loadWindow(db, fromMs, toMs);
  let recs = loaded.recs;
  if (entity && entity !== "all") recs = recs.filter((r) => r.entityId === null || r.entityId === entity);
  recs.sort(byStart(1));
  const asViewer = viewer ?? ({ id: "", level: "admin" } as Viewer);
  const lk = await lookupsFor(db, options.origin ?? "", recs, loaded.series, new ProjectResolver(db, asViewer));
  return recs.map((r) => toSummary(r, viewer ?? null, lk));
}

/** True when the viewer may call a meeting for at least one project (or outside any project). */
async function canCallAnyMeeting(db: Db, viewer: Viewer, resolver: ProjectResolver): Promise<boolean> {
  if (isAdmin(viewer)) return true;
  for (const id of await visibleProjects(db, viewer)) {
    const p = await resolver.get(id);
    if (p && !p.archived && p.canManage) return true;
  }
  return false;
}

/** GET /me/meetings/options. About 2 queries per visible project. */
export async function planningOptions(c: Context<AppEnv>, viewer: Viewer): Promise<MeetingPlanningOptions> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  const projects: MeetingPlanningOptions["projects"] = [];
  for (const id of await visibleProjects(db, viewer)) {
    const p = await resolver.get(id);
    if (!p || p.archived) continue;
    projects.push({ id: p.id, name: p.name, entityId: p.entityId, memberIds: await memberIdsOf(db, id), canCreate: p.canManage });
  }
  projects.sort((a, b) => a.name.localeCompare(b.name));
  const canCreateWithoutProject = isAdmin(viewer);
  const everyone = await loadPeople(db, apiOrigin(c));
  return {
    canCreate: canCreateWithoutProject || projects.some((p) => p.canCreate),
    canCreateWithoutProject,
    projects,
    people: [...everyone.values()].filter((p) => p.status === "active").map((p) => ({ id: p.id, name: p.name, role: p.role, ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}) })),
  };
}

/** POST /meetings/busy: invitees who already have a meeting in that time. */
export async function busyCheck(c: Context<AppEnv>, viewer: Viewer, query: MeetingBusyQuery): Promise<MeetingConflict[]> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  if (!(await canCallAnyMeeting(db, viewer, resolver))) forbidden("Only people who can call meetings can check who is free.");
  const start = Date.parse(query.start);
  const end = Date.parse(query.end);
  if (Number.isNaN(start) || Number.isNaN(end)) invalid("Choose a start and end time.");
  const { recs } = await loadWindow(db, start, end);
  const live = recs.filter((r) => r.cancelledAt === null);
  const slots = live.map((r) => ({ meetingId: r.id, start: r.start, end: r.end, personIds: [r.organizerId, ...r.invitees.map((i) => i.personId)] }));
  const hits = findConflicts(slots, { personIds: query.personIds, start, end, ...(query.excludeMeetingId ? { excludeMeetingId: query.excludeMeetingId } : {}) });
  const byId = new Map(live.map((r) => [r.id, r]));
  const refs = await loadPersonRefs(db, apiOrigin(c), hits.map((h) => h.personId));
  const out: MeetingConflict[] = [];
  for (const { personId, slot } of hits) {
    const other = byId.get(slot.meetingId);
    const person = refs.get(personId);
    if (!person) continue;
    out.push({
      person,
      start: new Date(slot.start).toISOString(),
      end: new Date(slot.end).toISOString(),
      title: other && (await canSee(other, viewer, resolver)) ? other.title : null,
    });
  }
  return out;
}


/** A meeting as calendar sync needs it. `key` stays the same when an occurrence of a series is edited. */
export interface CalendarMeeting {
  id: string;
  key: string;
  title: string;
  start: number;
  end: number;
  kind: "online" | "in-person";
  place: string | null;
  link: string | null;
  agenda: string;
  organizerName: string;
  cancelled: boolean;
  updatedAt: number;
}

/**
 * Calendar sync: meetings a person organises or is invited to overlapping [fromMs, toMs),
 * cancelled ones included. Being invited or organising is what lets them see it. 5 to 7 queries.
 */
export async function calendarMeetingsFor(db: Db, personId: string, fromMs: number, toMs: number): Promise<CalendarMeeting[]> {
  const { recs } = await loadWindow(db, fromMs, toMs, { personId });
  const refs = await loadPersonRefs(db, "", recs.map((r) => r.organizerId));
  return recs
    .sort(byStart(1))
    .map((r) => ({
      id: r.id,
      key: r.seriesId && r.occurrenceOn ? `${r.seriesId}__${r.occurrenceOn}` : r.id,
      title: r.title,
      start: r.start,
      end: r.end,
      kind: r.kind,
      place: r.place,
      link: r.link,
      agenda: r.agenda,
      organizerName: refs.get(r.organizerId)?.name ?? "Big Brain",
      cancelled: r.cancelledAt !== null,
      updatedAt: r.updatedAt,
    }));
}

/** Everyone a meeting write may change a calendar for: the organiser and every invitee. */
export function meetingAudience(rec: Pick<MeetingRec, "organizerId" | "invitees">): string[] {
  return [rec.organizerId, ...rec.invitees.map((i) => i.personId)];
}
