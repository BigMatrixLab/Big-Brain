import type { ActivityKind, Board, LaneCardsPage, CardCreateInput, CardSummary, EntityId, Lane, Person, Project, ProjectCreateInput, ProjectRole, ProjectUpdateInput } from "@big-brain/types";
import { ApiError } from "../errors";
import { people } from "../mock/fixtures";
import { conflict, hasLevel, invalid, notFound, nowIso, viewer } from "../mock/transport";
import { mockPostProjectActivity, mockReadableChannel } from "./chat";
import { NEW_PROJECT_LABELS, NEW_PROJECT_LANES } from "./projects-seed";
import { type BoardRow, type CardRow, type LaneRow, type ProjectRow, db, findPerson, labelFrom, laneFrom, nextId, placeAt, projectKey, roleWord } from "./projects-mock-data";
import { boardLanes, boardRow, cardSummary, laneCards, laneRow, laneView, projectRow, projectView, requireEdit, requireManage, requireSee } from "./projects-mock-views";

// ---------- Writes ----------

export function record(p: ProjectRow, kind: ActivityKind, summary: string, card: CardRow | null = null): void {
  const at = nowIso();
  db().events.push({ id: nextId("evt"), projectId: p.id, cardId: card?.id ?? null, kind, actorId: viewer().id, summary, at });
  p.updatedAt = at;
  if (card) card.updatedAt = at;
  announce(p, kind, summary, card);
}

/** Card changes whose lines in the project channel merge per person and card (as the API does). */
const EDIT_KINDS: ReadonlySet<ActivityKind> = new Set(["card_updated", "card_dates", "card_assigned", "card_labels"]);
/** What the API announces in the project channel (chat/project-activity.ts); the rest stays in the Activity tab. */
const ANNOUNCED: ReadonlySet<ActivityKind> = new Set(["card_created", "card_moved", "card_archived", "card_restored", "file_added", "file_deleted", ...EDIT_KINDS]);

/** The project channel's event line for an activity, near enough the API's wording for the mock. */
function announce(p: ProjectRow, kind: ActivityKind, summary: string, card: CardRow | null): void {
  if (!ANNOUNCED.has(kind)) return;
  const name = viewer().name;
  // The card is named by its reference: the channel draws it as a chip with the title.
  if (card && EDIT_KINDS.has(kind)) {
    mockPostProjectActivity(p.id, `${name} updated ${card.ref}`, summary.replace("this card", "it"), `card:${card.id}:${viewer().id}`);
    return;
  }
  mockPostProjectActivity(p.id, `${name} ${card ? summary.replace("this card", card.ref) : summary}`);
}

export function cleanName(raw: string | undefined, what: string, max = 80): string {
  const name = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!name) invalid(`Type a ${what}.`, { field: what });
  if (name.length > max) invalid(`Keep the ${what} to ${max} characters or fewer.`, { field: what });
  return name;
}

export function checkEntities(ids: EntityId[] | undefined): EntityId[] {
  const list = [...new Set(ids ?? [])].filter((e): e is EntityId => e === "solutions" || e === "lab");
  if (list.length === 0) invalid("Choose Company, Lab or both.", { field: "entityIds" });
  return list;
}

export function activePerson(id: string, what = "That person"): Person {
  const p = people.find((x) => x.id === id);
  if (!p) notFound(what);
  if (p.status === "deactivated") invalid(`${p.name} is deactivated and cannot join projects.`);
  return p;
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function checkDate(value: string | null | undefined, field: string): string | null | undefined {
  if (value === undefined || value === null || value === "") return value === "" ? null : value;
  if (!DATE_RE.test(value) || Number.isNaN(Date.parse(value))) invalid("Enter a date like 20 Nov 2026.", { field });
  return value;
}

export function createProject(input: ProjectCreateInput): Project {
  if (!hasLevel("admin")) throw new ApiError("forbidden", "Only Admins and Superadmins can create projects.", 403);
  const s = db();
  const name = cleanName(input.name, "project name");
  if (s.projects.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    conflict(`A project called ${name} already exists. Choose another name.`);
  }
  const entityIds = checkEntities(input.entityIds);
  const lead = activePerson(input.leadId, "That lead");
  const me = viewer();
  const overseerId = me.id === lead.id ? (input.memberIds.find((m) => m !== lead.id) ?? null) : me.id;
  if (!overseerId) invalid("Add one more member to be the Overseer. The Lead and the Overseer must be different people.");
  const now = nowIso();
  const memberIds = [...new Set([lead.id, overseerId, ...input.memberIds])];
  memberIds.forEach((m) => activePerson(m));
  const id = `prj_${nextId("n").slice(2)}`;
  const project: ProjectRow = {
    id,
    name,
    key: projectKey(name, s.projects.map((p) => p.key)),
    description: (input.description ?? "").trim(),
    entityIds,
    status: "active",
    channelId: `ch_${id.slice(4)}`,
    recentMessageCount: 0,
    lastMessageAt: null,
    nextRef: 1,
    members: memberIds.map((personId) => ({
      personId,
      role: personId === lead.id ? "lead" : personId === overseerId ? "overseer" : "member",
      addedAt: now,
    })),
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
  };
  s.projects.push(project);
  const boardId = `brd_${id.slice(4)}`;
  s.boards.push({ id: boardId, projectId: id, name: "Main board", labels: NEW_PROJECT_LABELS.map((l) => labelFrom(l, boardId)) });
  s.lanes.push(...NEW_PROJECT_LANES.map((l, i) => laneFrom(l, `lane_${id.slice(4)}_${i}`, boardId, i)));
  record(project, "project_created", `created the project ${name}`);
  return projectView(project);
}

export function updateProject(id: string, input: ProjectUpdateInput): Project {
  const p = projectRow(id);
  requireManage(p);
  if (p.status === "archived") conflict("This project is archived. Restore it to change its settings.");
  const changes: string[] = [];
  if (input.name !== undefined) {
    const name = cleanName(input.name, "project name");
    if (name !== p.name) {
      if (db().projects.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) {
        conflict(`A project called ${name} already exists. Choose another name.`);
      }
      changes.push(`renamed the project to ${name}`);
      p.name = name;
    }
  }
  if (input.description !== undefined && input.description.trim() !== p.description) {
    if (input.description.length > 2000) invalid("Keep the description to 2,000 characters or fewer.", { field: "description" });
    p.description = input.description.trim();
    changes.push("updated the description");
  }
  if (input.entityIds !== undefined) {
    const entityIds = checkEntities(input.entityIds);
    if (entityIds.join() !== p.entityIds.join()) {
      p.entityIds = entityIds;
      changes.push(`tagged the project ${entityIds.map((e) => (e === "lab" ? "Lab" : "Company")).join(" and ")}`);
    }
  }
  for (const summary of changes) record(p, "project_updated", summary);
  return projectView(p);
}

export function setStatus(id: string, status: "active" | "archived"): Project {
  const p = projectRow(id);
  requireManage(p);
  if (p.status === status) return projectView(p);
  p.status = status;
  p.archivedAt = status === "archived" ? nowIso() : null;
  record(p, status === "archived" ? "project_archived" : "project_restored", status === "archived" ? "archived the project" : "restored the project");
  return projectView(p);
}

export function addMember(id: string, personId: string, role: ProjectRole = "member"): Project {
  const p = projectRow(id);
  requireManage(p);
  if (p.status === "archived") conflict("This project is archived. Restore it to change its members.");
  const person = activePerson(personId);
  if (p.members.some((m) => m.personId === personId)) conflict(`${person.name} is already a member of ${p.name}.`);
  if (role === "overseer") demoteOverseer(p);
  p.members.push({ personId, role, addedAt: nowIso() });
  record(p, "member_added", `added ${person.name} as ${roleWord(role)}`);
  return projectView(p);
}

export function demoteOverseer(p: ProjectRow): void {
  for (const m of p.members) if (m.role === "overseer") m.role = "member";
}

export function setMemberRole(id: string, personId: string, role: ProjectRole): Project {
  const p = projectRow(id);
  requireManage(p);
  if (p.status === "archived") conflict("This project is archived. Restore it to change its members.");
  const member = p.members.find((m) => m.personId === personId) ?? notFound("That member");
  if (member.role === role) return projectView(p);
  if (member.role === "overseer") invalid("A project needs exactly one Overseer. Make someone else the Overseer first.");
  if (member.role === "lead" && p.members.filter((m) => m.role === "lead").length === 1) {
    invalid("A project needs at least one Lead. Make someone else a Lead first.");
  }
  if (role === "overseer") demoteOverseer(p);
  member.role = role;
  record(p, "member_role_changed", `made ${findPerson(personId).name} ${roleWord(role)}`);
  return projectView(p);
}

export function removeMember(id: string, personId: string): Project {
  const p = projectRow(id);
  requireManage(p);
  if (p.status === "archived") conflict("This project is archived. Restore it to change its members.");
  const member = p.members.find((m) => m.personId === personId) ?? notFound("That member");
  if (member.role === "overseer") invalid("A project needs exactly one Overseer. Make someone else the Overseer first.");
  if (member.role === "lead" && p.members.filter((m) => m.role === "lead").length === 1) {
    invalid("A project needs at least one Lead. Make someone else a Lead first.");
  }
  p.members = p.members.filter((m) => m.personId !== personId);
  record(p, "member_removed", `removed ${findPerson(personId).name} from the project`);
  return projectView(p);
}

/** `perLane` sends only the first N cards of each lane; `laneTotals` always counts them all. */
export function boardView(b: BoardRow, perLane?: number): Board {
  const p = projectRow(b.projectId);
  requireSee(p);
  const view = projectView(p);
  const lanes = boardLanes(b.id);
  return {
    id: b.id,
    name: b.name,
    project: { id: view.id, name: view.name, key: view.key, entityIds: view.entityIds, status: view.status, members: view.members, permissions: view.permissions },
    lanes: lanes.map(laneView),
    cards: lanes.flatMap((l) => laneCards(l.id).slice(0, perLane)).map(cardSummary),
    laneTotals: Object.fromEntries(lanes.map((l) => [l.id, laneCards(l.id).length])),
    labels: b.labels.map((l) => ({ ...l })),
  };
}

export function addLane(boardId: string, rawName: string): Lane {
  const b = boardRow(boardId);
  const p = projectRow(b.projectId);
  requireEdit(p);
  const name = cleanName(rawName, "lane name", 40);
  const lanes = boardLanes(b.id);
  if (lanes.some((l) => l.name.toLowerCase() === name.toLowerCase())) conflict(`This board already has a lane called ${name}.`);
  const lane: LaneRow = { id: nextId("lane"), boardId: b.id, name, wipLimit: null, done: false, position: lanes.length };
  // New lanes go before Done, where work usually happens.
  const doneIndex = lanes.findIndex((l) => l.done);
  db().lanes.push(lane);
  if (doneIndex >= 0) renumberLanes(placeAt([...lanes, lane], lane, doneIndex));
  record(p, "lane_added", `added the lane ${name}`);
  return laneView(lane);
}

export function renumberLanes(order: LaneRow[]): void {
  order.forEach((l, i) => {
    l.position = i;
  });
}

export function updateLane(laneId: string, input: { name?: string; wipLimit?: number | null }): Lane {
  const lane = laneRow(laneId);
  const p = projectRow(boardRow(lane.boardId).projectId);
  requireEdit(p);
  if (input.name !== undefined) {
    const name = cleanName(input.name, "lane name", 40);
    if (name !== lane.name) {
      if (boardLanes(lane.boardId).some((l) => l.id !== lane.id && l.name.toLowerCase() === name.toLowerCase())) {
        conflict(`This board already has a lane called ${name}.`);
      }
      record(p, "lane_updated", `renamed the lane ${lane.name} to ${name}`);
      lane.name = name;
    }
  }
  if (input.wipLimit !== undefined) {
    const limit = input.wipLimit;
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 99)) invalid("Set a limit from 1 to 99, or none.", { field: "wipLimit" });
    if (limit !== lane.wipLimit) {
      lane.wipLimit = limit;
      record(p, "lane_updated", limit === null ? `removed the card limit on ${lane.name}` : `set a limit of ${limit} cards on ${lane.name}`);
    }
  }
  return laneView(lane);
}

export function moveLane(laneId: string, index: number): Lane[] {
  const lane = laneRow(laneId);
  const p = projectRow(boardRow(lane.boardId).projectId);
  requireEdit(p);
  const order = placeAt(boardLanes(lane.boardId), lane, index);
  renumberLanes(order);
  record(p, "lane_updated", `moved the lane ${lane.name} to position ${order.indexOf(lane) + 1}`);
  return order.map(laneView);
}

/** The server's rule: the message must be in a conversation of the card's own project that the viewer can read. */
export function checkedSource(projectId: string, source: { conversationId: string; messageId: string }) {
  const channel = mockReadableChannel(source.conversationId);
  if (!channel) throw new ApiError("forbidden", "You cannot read that conversation, so you cannot make a card from it.", 403);
  if (channel.projectId !== projectId) invalid("Make a card only from a message in this project's channel.");
  return source;
}

export function createCard(boardId: string, input: CardCreateInput): CardSummary {
  const b = boardRow(boardId);
  const p = projectRow(b.projectId);
  requireEdit(p);
  const lane = laneRow(input.laneId);
  if (lane.boardId !== b.id) invalid("That lane is on another board.");
  const title = cleanName(input.title, "card title", 200);
  const source = input.source ? checkedSource(p.id, input.source) : undefined;
  const now = nowIso();
  const card: CardRow = {
    id: nextId("crd"),
    ref: `${p.key}-${p.nextRef}`,
    projectId: p.id,
    boardId: b.id,
    laneId: lane.id,
    position: laneCards(lane.id).length,
    title,
    description: input.description ?? "",
    labelIds: [],
    priority: "low",
    assigneeIds: [],
    startOn: null,
    dueOn: null,
    checklist: [],
    attachments: [],
    comments: [],
    watcherIds: [viewer().id],
    createdById: viewer().id,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    ...(source ? { source } : {}),
  };
  p.nextRef += 1;
  db().cards.push(card);
  record(p, "card_created", `added this card to ${lane.name}`, card);
  return cardSummary(card);
}

/** A board's archived cards, newest archived first. */
export function archivedCards(boardId: string): CardSummary[] {
  const b = boardRow(boardId);
  requireSee(projectRow(b.projectId));
  return db()
    .cards.filter((c) => c.boardId === b.id && c.archivedAt)
    .sort((x, y) => (y.archivedAt ?? "").localeCompare(x.archivedAt ?? ""))
    .map(cardSummary);
}

/** One page of a lane's open cards, for "Load more". */
export function laneCardsPage(laneId: string, offset: number, limit: number): LaneCardsPage {
  const lane = laneRow(laneId);
  requireSee(projectRow(boardRow(lane.boardId).projectId));
  const all = laneCards(laneId);
  return { items: all.slice(offset, offset + limit).map(cardSummary), total: all.length };
}
