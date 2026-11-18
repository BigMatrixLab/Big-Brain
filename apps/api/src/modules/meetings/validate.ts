import type { Db } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { EntityId, MeetingInput, MeetingKind, MeetingRecurrence } from "@big-brain/types";
import { forbidden, invalid } from "../../common/errors";
import { loadPeople } from "../../common/people";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { memberIdsOf, type ProjectCtx, type ProjectResolver } from "./projects";
import { recurrenceProblem } from "./recurrence";
import type { MeetingRec } from "./types";

const HTTP_URL = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
const HOUR = 3_600_000;

export interface CleanInput {
  title: string;
  start: number;
  end: number;
  kind: MeetingKind;
  place: string | null;
  link: string | null;
  project: ProjectCtx | null;
  inviteeIds: string[];
  agenda: string;
  entityId: EntityId | null;
  postToChannel: boolean;
  /** Undefined when the input did not mention it. */
  recurrence: MeetingRecurrence | null | undefined;
}

/** A project's Leads and Overseer, Admins and Superadmins call its meetings; archived projects take none. */
const canCreateFor = (project: ProjectCtx): boolean => !project.archived && project.canManage;

/** The input with the existing meeting's values filling what the patch leaves out. */
export function mergeInput(patch: Partial<MeetingInput> & { place?: string | null; link?: string | null; agenda?: string | null }, rec: MeetingRec): MeetingInput {
  return {
    title: patch.title ?? rec.title,
    start: patch.start ?? new Date(rec.start).toISOString(),
    end: patch.end ?? new Date(rec.end).toISOString(),
    kind: patch.kind ?? rec.kind,
    place: patch.place ?? rec.place ?? undefined,
    link: patch.link ?? rec.link ?? undefined,
    projectId: patch.projectId !== undefined ? (patch.projectId ?? undefined) : (rec.projectId ?? undefined),
    inviteeIds: patch.inviteeIds ?? rec.invitees.map((i) => i.personId),
    agenda: patch.agenda ?? rec.agenda,
    entityId: patch.entityId !== undefined ? patch.entityId : rec.entityId,
    postToChannel: patch.postToChannel ?? rec.postToChannel,
    ...(patch.recurrence !== undefined ? { recurrence: patch.recurrence } : {}),
  };
}

/** Checks a create or change. Field problems come back as invalid_input with `details.fields`. */
export async function validateInput(
  db: Db,
  viewer: Viewer,
  resolver: ProjectResolver,
  input: MeetingInput,
  nowMs: number,
  existing?: MeetingRec,
): Promise<CleanInput> {
  const fields: Record<string, string> = {};
  const title = (input.title ?? "").trim();
  if (!title) fields.title = 'Enter a title, for example "Scriptor weekly sync".';
  else if (title.length > 120) fields.title = "Keep the title under 120 characters.";

  const start = Date.parse(input.start);
  const end = Date.parse(input.end);
  if (Number.isNaN(start)) fields.start = "Choose a date and start time.";
  else if (Number.isNaN(end) || end <= start) fields.end = "Choose an end time after the start time.";
  else if (end - start > 12 * HOUR) fields.end = "Keep a meeting under 12 hours.";
  if (!fields.start && (!existing || existing.start !== start) && start < nowMs) fields.start = "Choose a start time later than now.";

  const kind: MeetingKind = input.kind === "in-person" ? "in-person" : "online";
  const link = (input.link ?? "").trim();
  const place = (input.place ?? "").trim();
  if (kind === "online" && !HTTP_URL.test(link)) fields.link = "Paste the meeting link, starting with https://.";
  if (kind === "in-person" && !place) fields.place = "Enter the room or address.";

  let project: ProjectCtx | null = null;
  if (input.projectId) {
    project = await resolver.get(input.projectId);
    if (!project) await resolver.access(input.projectId); // throws the module's not_found or forbidden
    if (project && !canCreateFor(project) && existing?.projectId !== project.id) {
      forbidden("Only the project's Leads and Overseer, Admins and Superadmins can call its meetings.");
    }
  } else if (!isAdmin(viewer) && !existing) {
    forbidden("Choose a project. Only Admins and Superadmins can call a meeting outside a project.");
  }

  const organizerId = existing?.organizerId ?? viewer.id;
  const inviteeIds = [...new Set(input.inviteeIds ?? [])].filter((id) => id !== organizerId);
  if (inviteeIds.length === 0) fields.inviteeIds = "Invite at least one person.";
  else {
    const people = await loadPeople(db, "", inviteeIds);
    const members = project ? new Set(await memberIdsOf(db, project.id)) : null;
    for (const id of inviteeIds) {
      const person = people.get(id);
      if (!person || person.status !== "active") {
        fields.inviteeIds = "Someone in the list can no longer be invited. Remove them and try again.";
        break;
      }
      if (project && members && !members.has(id) && person.level === "member") {
        fields.inviteeIds = `${person.name} is not in ${project.name}. Add them to the project first.`;
        break;
      }
    }
  }

  const agenda = (input.agenda ?? "").trim();
  if (agenda.length > 4000) fields.agenda = "Keep the agenda under 4,000 characters.";

  if (input.recurrence && !Number.isNaN(start)) {
    const problem = recurrenceProblem(input.recurrence, dhakaDayKey(start));
    if (problem) fields.recurrence = problem;
  }

  if (Object.keys(fields).length > 0) invalid("Check the highlighted fields.", { fields });

  return {
    title,
    start,
    end,
    kind,
    place: kind === "in-person" ? place : null,
    link: kind === "online" ? link : null,
    project,
    inviteeIds,
    agenda,
    entityId: project ? project.entityId : (input.entityId ?? null),
    postToChannel: Boolean(project && input.postToChannel),
    recurrence: input.recurrence === undefined ? undefined : input.recurrence ? { ...input.recurrence } : null,
  };
}
