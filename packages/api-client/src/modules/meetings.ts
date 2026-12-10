import type { Meeting, MeetingActionItem, MeetingActionItemInput, MeetingActionItemPatch, MeetingBusyQuery, MeetingConflict, MeetingInput, MeetingListQuery, MeetingNotes, MeetingPlanningOptions, MeetingPoster, MeetingScope, MeetingSummary } from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { httpMeetingCards, type MeetingCardsApi } from "./meetings-cards";

export { EXPAND_WEEKS, overlaps, findConflicts, dhakaWeekBounds, addDays, recurrenceProblem, expandOccurrences, occurrenceOn } from "./meetings-helpers";
export type { BusySlot, Occurrence } from "./meetings-helpers";
export { setMockMeetingsClock, all, resetMockMeetings } from "./meetings-mock-data";
export type { StoredInvitee, StoredActionItem, StoredMeeting } from "./meetings-mock-data";
export { mockMeetingsApi, mockMeetingsOfPerson, mockOrganisedMeetings } from "./meetings-mock";

/**
 * Meetings (feature plan, Meetings). A project's Leads and Overseer, and
 * Admins and Superadmins, call meetings; Admins and Superadmins may also call
 * one outside any project (a town hall). People see meetings they are invited
 * to, and project members see every meeting of their project. There is no
 * RSVP: invitees are told, and the organiser records attendance afterwards.
 * Meetings may repeat; each occurrence has its own notes and action items.
 */
export interface MeetingsApi extends MeetingCardsApi {
  /** The signed-in person's meetings, or every meeting of one project with `projectId`. */
  list(query?: MeetingListQuery): Promise<MeetingSummary[]>;
  /** A meeting or occurrence. A series id opens its next occurrence. */
  get(id: string): Promise<Meeting>;
  /** Creates the meeting (or series) and notifies the invitees (email and a message from the organiser). */
  create(input: MeetingInput): Promise<Meeting>;
  /** Changes the meeting, or with scope "following" this and later occurrences, and notifies the invitees. */
  update(id: string, input: Partial<MeetingInput>, scope?: MeetingScope): Promise<Meeting>;
  /** Cancels the meeting (or this and later occurrences) and notifies the invitees. It stays on record. */
  cancel(id: string, reason?: string, scope?: MeetingScope): Promise<Meeting>;
  /** Saves the notes. Organiser, project Lead and Admins write them; invitees read them. */
  saveNotes(id: string, text: string): Promise<MeetingNotes>;
  /** The meeting's own waiting-room poster (one HTML page), or `html: null` when none was uploaded. */
  poster(id: string): Promise<MeetingPoster>;
  /** Uploads the poster. Organiser, project Lead and Admins only. A repeating meeting shares one poster. */
  savePoster(id: string, html: string): Promise<MeetingPoster>;
  removePoster(id: string): Promise<void>;
  addActionItem(id: string, input: MeetingActionItemInput): Promise<MeetingActionItem>;
  /** Editors change anything; the assignee may only check their own item on or off. */
  updateActionItem(id: string, itemId: string, patch: MeetingActionItemPatch): Promise<MeetingActionItem>;
  /** Soft-deletes an action item; `restoreActionItem` undoes it. */
  removeActionItem(id: string, itemId: string): Promise<void>;
  restoreActionItem(id: string, itemId: string): Promise<MeetingActionItem>;
  /** Records who came. Invitees not listed are marked absent. */
  setAttendance(id: string, attendedIds: string[]): Promise<Meeting>;
  /** Projects, people and permissions for the "New meeting" form. */
  options(): Promise<MeetingPlanningOptions>;
  /** Invitees who already have a meeting in that time. */
  busy(query: MeetingBusyQuery): Promise<MeetingConflict[]>;
}

// ---------- HTTP ----------

const path = (id: string) => `/v1/meetings/${encodeURIComponent(id)}`;

export function httpMeetingsApi(http: Http): MeetingsApi {
  return {
    ...httpMeetingCards(http),
    list: ({ projectId, ...query } = {}) => {
      const search = qs({ range: query.range, from: query.from, to: query.to, entity: query.entity, show: query.show });
      return http.get(projectId ? `/v1/projects/${encodeURIComponent(projectId)}/meetings${search}` : `/v1/me/meetings${search}`);
    },
    get: (id) => http.get(path(id)),
    create: (input) =>
      http.post(input.projectId ? `/v1/projects/${encodeURIComponent(input.projectId)}/meetings` : "/v1/meetings", input),
    update: (id, input, scope = "this") => http.patch(`${path(id)}${qs({ scope })}`, input),
    cancel: (id, reason, scope = "this") => http.post(`${path(id)}/cancel`, { reason, scope }),
    saveNotes: (id, text) => http.put(`${path(id)}/notes`, { text }),
    poster: (id) => http.get(`${path(id)}/poster`),
    savePoster: (id, html) => http.put(`${path(id)}/poster`, { html }),
    removePoster: (id) => http.delete(`${path(id)}/poster`),
    addActionItem: (id, input) => http.post(`${path(id)}/action-items`, input),
    updateActionItem: (id, itemId, patch) => http.patch(`${path(id)}/action-items/${encodeURIComponent(itemId)}`, patch),
    removeActionItem: (id, itemId) => http.delete(`${path(id)}/action-items/${encodeURIComponent(itemId)}`),
    restoreActionItem: (id, itemId) => http.post(`${path(id)}/action-items/${encodeURIComponent(itemId)}/restore`),
    setAttendance: (id, attendedIds) => http.put(`${path(id)}/attendance`, { attendedIds }),
    options: () => http.get("/v1/me/meetings/options"),
    busy: (query) => http.post("/v1/meetings/busy", query),
  };
}
