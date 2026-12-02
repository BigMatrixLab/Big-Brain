import { formatShortDayKey, homeRoutes } from "@big-brain/shared";
import type { ExpenseRequest, LeaveRequest, TimelineEvent, TimelinePage, TimelineQuery } from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { ApiError } from "../errors";
import { hasLevel, invalid, mockRead, viewer } from "../mock/transport";
import { getMockSettings } from "../mock/scenario";
import { mockAuditApi } from "./audit";
import { mockFinanceApi, mockRequestsOfProject } from "./finance";
import { mockLeaveApi } from "./leave";
import { mockCanOpenProfile } from "./people-hub";
import { mockProjectsApi, mockProjectsSnapshot } from "./projects";

/*
 * Activity timelines (docs/01-product/connected-plan.md, Phase 4), merged newest first and paged by a cursor.
 * The mock applies the server's visibility per source: cards for anyone who may open the profile (a project Lead
 * only in shared projects), expense requests and leave for Superadmins and the person, audit lines for Superadmins;
 * a project's expense requests for Superadmins only. Funding call and document events are not in the mock.
 */

export interface TimelineApi {
  /** Anyone who may open the profile (not_found otherwise). Each source keeps its tab's audience. */
  person(personId: string, query?: TimelineQuery): Promise<TimelinePage>;
  /** Project members, Admins and Superadmins (forbidden for an outsider). Money events for Superadmins only. */
  project(projectId: string, query?: TimelineQuery): Promise<TimelinePage>;
}

export function httpTimelineApi(http: Http): TimelineApi {
  const params = (q: TimelineQuery) => qs({ before: q.before, limit: q.limit });
  return {
    person: (id, query = {}) => http.get(`/v1/people/${encodeURIComponent(id)}/timeline${params(query)}`),
    project: (id, query = {}) => http.get(`/v1/projects/${encodeURIComponent(id)}/timeline${params(query)}`),
  };
}

// ---------- Mock ----------

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

function encode(e: Pick<TimelineEvent, "at" | "id">): string {
  return btoa(`${e.at}|${e.id}`);
}

function decode(raw: string | undefined): { at: string; id: string } | null {
  if (!raw) return null;
  try {
    const text = atob(raw);
    const bar = text.indexOf("|");
    if (bar > 0 && !Number.isNaN(Date.parse(text.slice(0, bar)))) return { at: text.slice(0, bar), id: text.slice(bar + 1) };
  } catch {
    // Falls through to the error below.
  }
  return invalid("That cursor is not valid. Reload the list.", { before: "cursor" });
}

/** Newest first, then the page after the cursor. */
function page(events: TimelineEvent[], query: TimelineQuery): TimelinePage {
  const limit = query.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) invalid(`Ask for between 1 and ${MAX_LIMIT} events.`, { limit: "range" });
  const cursor = decode(query.before);
  const sorted = [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.id < b.id ? 1 : -1));
  const older = cursor ? sorted.filter((e) => Date.parse(e.at) < Date.parse(cursor.at) || (Date.parse(e.at) === Date.parse(cursor.at) && e.id < cursor.id)) : sorted;
  const events_ = older.slice(0, limit);
  const last = events_[events_.length - 1];
  return { events: events_, nextCursor: older.length > limit && last ? encode(last) : null };
}

function requestEvents(requests: ExpenseRequest[]): TimelineEvent[] {
  return requests.flatMap((r) => {
    const out: TimelineEvent[] = [{ id: `expense:${r.id}:submitted`, at: r.submittedAt, kind: "finance", summary: `submitted expense request ${r.reference}`, actor: r.requester }];
    if (r.decidedAt && r.decidedBy && (r.status === "approved" || r.status === "rejected" || r.status === "paid")) {
      out.push({ id: `expense:${r.id}:decided`, at: r.decidedAt, kind: "finance", summary: `${r.status === "rejected" ? "rejected" : "approved"} expense request ${r.reference}`, actor: r.decidedBy });
    }
    return out;
  });
}

function leaveEvents(requests: LeaveRequest[]): TimelineEvent[] {
  return requests.map((r) => ({
    id: `leave:${r.id}:requested`,
    at: r.createdAt,
    kind: "leave",
    summary: `requested leave for ${r.startOn === r.endOn ? formatShortDayKey(r.startOn) : `${formatShortDayKey(r.startOn)} to ${formatShortDayKey(r.endOn)}`}`,
    actor: r.person,
  }));
}

export function mockTimelineApi(): TimelineApi {
  const projects = mockProjectsApi();

  /** Card history of the projects the viewer may open, with each card named and linked. */
  async function cardEvents(projectIds: string[], by?: string): Promise<TimelineEvent[]> {
    const lists = await Promise.all(projectIds.map((id) => projects.activity(id)));
    return lists.flat().filter((e) => !by || e.actor.id === by).map((e) => {
      const ref = e.card?.ref;
      const summary = !ref ? e.summary : e.summary.includes("this card") ? e.summary.replace("this card", ref) : `${e.summary} on ${ref}`;
      return { id: `card:${e.id}`, at: e.at, kind: "card" as const, summary, actor: e.actor, href: ref ? homeRoutes.board(e.projectId, ref) : homeRoutes.project(e.projectId) };
    });
  }

  return {
    person: async (id, query = {}) => {
      await mockRead(() => 0);
      const me = viewer();
      if (!mockCanOpenProfile(me, id)) throw new ApiError("not_found", "That person was not found.", 404);
      if (getMockSettings().scenario === "empty") return { events: [], nextCursor: null };
      const self = me.id === id;
      const superadmin = hasLevel("superadmin", me);
      const sharedOnly = !self && me.level === "member";
      const theirs = mockProjectsSnapshot().filter((p) => p.memberIds.includes(id) && (!sharedOnly || p.memberIds.includes(me.id)));
      const events = await cardEvents(theirs.map((p) => p.id), id);
      if (superadmin || self) {
        const finance = mockFinanceApi();
        const requests = self ? await finance.myRequests() : (await finance.allRequests()).filter((r) => r.requester.id === id);
        const leave = mockLeaveApi();
        const leaves = self ? (await leave.me()).requests : (await leave.listRequests()).filter((r) => r.person.id === id);
        events.push(...requestEvents(requests), ...leaveEvents(leaves));
      }
      if (superadmin) {
        const audit = await mockAuditApi().list({ personId: id, limit: 100 });
        events.push(...audit.items.map((a): TimelineEvent => ({ id: `audit:${a.id}`, at: a.at, kind: "audit", summary: a.details.charAt(0).toLowerCase() + a.details.slice(1), actor: a.actor })));
      }
      return page(events, query);
    },

    project: async (id, query = {}) => {
      await mockRead(() => 0);
      // activity() throws the server's not_found and forbidden for a project the viewer may not open.
      const events = await cardEvents([id]);
      if (getMockSettings().scenario === "empty") return { events: [], nextCursor: null };
      if (hasLevel("superadmin")) events.push(...requestEvents(mockRequestsOfProject(id)));
      return page(events, query);
    },
  };
}
