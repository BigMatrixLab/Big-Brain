import { isFinishedLane, noReturnAt } from "@big-brain/shared";
import type { ActivityEvent, CardDetail, CardRelief, CardSummary, EntityId, Lane, Person, Project, ProjectPermissions } from "@big-brain/types";
import { ApiError } from "../errors";
import { personRef } from "../mock/fixtures";
import { conflict, hasLevel, notFound, viewer } from "../mock/transport";
import { mockReadableChannel } from "./chat";
import { mockProjectExtras } from "./projects-hub";
import { type BoardRow, type CardRow, type EventRow, type LaneRow, type ProjectRow, db, findPerson, mentionHandle, state, todayKey } from "./projects-mock-data";

// ---------- Access ----------

export function permissionsFor(p: ProjectRow, who: Person = viewer()): ProjectPermissions & { canSee: boolean } {
  const member = p.members.find((m) => m.personId === who.id);
  const admin = hasLevel("admin", who);
  const canSee = admin || Boolean(member);
  const canManage = admin || member?.role === "lead" || member?.role === "overseer";
  return { canSee, canEdit: canSee && p.status === "active", canManage };
}

export function projectRow(id: string): ProjectRow {
  return db().projects.find((p) => p.id === id) ?? notFound("That project");
}

export function requireSee(p: ProjectRow): void {
  if (!permissionsFor(p).canSee) {
    throw new ApiError("forbidden", "You are not a member of this project. Ask its Lead to add you if you need it.", 403);
  }
}

export function requireEdit(p: ProjectRow): void {
  requireSee(p);
  if (p.status === "archived") conflict("This project is archived. Restore it to make changes.");
}

export function requireManage(p: ProjectRow): void {
  requireSee(p);
  if (!permissionsFor(p).canManage) {
    throw new ApiError("forbidden", "Only the project's Leads, its Overseer and Admins can change its settings.", 403);
  }
}

export function boardRow(id: string): BoardRow {
  return db().boards.find((b) => b.id === id) ?? notFound("That board");
}

export function laneRow(id: string): LaneRow {
  return db().lanes.find((l) => l.id === id) ?? notFound("That lane");
}

export function cardRow(idOrRef: string): CardRow {
  const key = idOrRef.trim();
  return db().cards.find((c) => c.id === key || c.ref.toLowerCase() === key.toLowerCase()) ?? notFound("That card");
}

// ---------- Views ----------

export function projectView(p: ProjectRow): Project {
  const s = db();
  const today = todayKey();
  const open = s.cards.filter((c) => c.projectId === p.id && !c.archivedAt);
  const doneLanes = new Set(s.lanes.filter(isFinishedLane).map((l) => l.id));
  const unfinished = open.filter((c) => !doneLanes.has(c.laneId));
  const me = viewer();
  return {
    id: p.id,
    name: p.name,
    key: p.key,
    description: p.description,
    entityIds: [...p.entityIds],
    status: p.status,
    members: p.members.map((m) => ({ person: personRef(m.personId), projectRole: m.role, addedAt: m.addedAt })),
    boards: s.boards
      .filter((b) => b.projectId === p.id)
      .map((b) => ({ id: b.id, projectId: p.id, name: b.name, cardCount: open.filter((c) => c.boardId === b.id).length })),
    chat: { channelId: p.channelId, recentMessageCount: p.recentMessageCount, lastMessageAt: p.lastMessageAt },
    ...mockProjectExtras(p.id),
    openCardCount: unfinished.length,
    overdueCardCount: unfinished.filter((c) => c.dueOn !== null && c.dueOn < today).length,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    archivedAt: p.archivedAt,
    myRole: p.members.find((m) => m.personId === me.id)?.role ?? null,
    permissions: (({ canEdit, canManage }) => ({ canEdit, canManage }))(permissionsFor(p)),
  };
}

export function laneView(l: LaneRow): Lane {
  return { id: l.id, boardId: l.boardId, name: l.name, wipLimit: l.wipLimit, done: l.done };
}

export function boardLanes(boardId: string): LaneRow[] {
  return db()
    .lanes.filter((l) => l.boardId === boardId)
    .sort((a, b) => a.position - b.position);
}

export function laneCards(laneId: string): CardRow[] {
  return db()
    .cards.filter((c) => c.laneId === laneId && !c.archivedAt)
    .sort((a, b) => a.position - b.position);
}

export function cardSummary(c: CardRow): CardSummary {
  const board = boardRow(c.boardId);
  const lane = laneRow(c.laneId);
  const items = c.checklist.filter((i) => !i.deletedAt);
  return {
    id: c.id,
    ref: c.ref,
    projectId: c.projectId,
    boardId: c.boardId,
    laneId: c.laneId,
    title: c.title,
    labels: board.labels.filter((l) => c.labelIds.includes(l.id)),
    priority: c.priority,
    assignees: c.assigneeIds.map(personRef),
    startOn: c.startOn,
    dueOn: c.dueOn,
    done: isFinishedLane(lane),
    checklist: { done: items.filter((i) => i.done).length, total: items.length },
    commentCount: c.comments.length,
    attachmentCount: c.attachments.length,
    watching: c.watcherIds.includes(viewer().id),
    archivedAt: c.archivedAt,
    updatedAt: c.updatedAt,
  };
}

export function eventView(e: EventRow): ActivityEvent {
  const card = e.cardId ? db().cards.find((c) => c.id === e.cardId) : undefined;
  return {
    id: e.id,
    projectId: e.projectId,
    kind: e.kind,
    actor: personRef(e.actorId),
    summary: e.summary,
    at: e.at,
    card: card ? { id: card.id, ref: card.ref, title: card.title, boardId: card.boardId } : null,
  };
}

/** Newest first. Reverse the list first so events written in the same millisecond keep the latest on top. */
export function newest<T extends { at: string }>(a: T, b: T): number {
  return b.at.localeCompare(a.at);
}

/** Assigned by someone else and not managing the project: they ask for relief instead of taking themselves off. */
export function boundToCard(c: CardRow, p: ProjectRow): boolean {
  const me = viewer().id;
  return c.assigneeIds.includes(me) && c.assignedBy?.[me] !== me && !permissionsFor(p).canManage;
}

function reliefView(c: CardRow, p: ProjectRow): CardRelief {
  const at = noReturnAt(c.dueOn);
  if (c.archivedAt || p.status === "archived" || cardSummary(c).done) return { noReturnAt: at, applies: false, requests: [] };
  const me = viewer().id;
  const canAnswer = (personId: string) => personId !== me && (c.assignedBy?.[personId] === me || permissionsFor(p).canManage);
  return {
    noReturnAt: at,
    applies: boundToCard(c, p),
    requests: (c.relief ?? [])
      .filter((r) => c.assigneeIds.includes(r.personId) && (r.personId === me || canAnswer(r.personId)))
      .map((r) => ({ id: r.id, person: personRef(r.personId), reason: r.reason, askedAt: r.askedAt, canAnswer: canAnswer(r.personId) })),
  };
}

export function cardDetail(c: CardRow): CardDetail {
  const p = projectRow(c.projectId);
  const perms = permissionsFor(p);
  return {
    ...cardSummary(c),
    description: c.description,
    checklistItems: c.checklist
      .filter((i) => !i.deletedAt)
      .map((i) => ({ id: i.id, text: i.text, done: i.done, doneBy: i.doneById ? personRef(i.doneById) : null, doneAt: i.doneAt })),
    attachments: c.attachments.map((a) => ({
      id: a.id,
      projectFileId: a.projectFileId,
      name: a.name,
      sizeBytes: a.sizeBytes,
      mimeType: a.mimeType,
      uploadedBy: personRef(a.uploadedById),
      uploadedAt: a.uploadedAt,
      ...(a.fileId ? { fileId: a.fileId } : {}),
    })),
    comments: c.comments.map((m) => ({
      id: m.id,
      author: personRef(m.authorId),
      text: m.text,
      mentions: mentionsIn(m.text, p),
      createdAt: m.createdAt,
      editedAt: m.editedAt,
    })),
    watchers: c.watcherIds.map(personRef),
    history: db()
      .events.filter((e) => e.cardId === c.id)
      .reverse()
      .sort(newest)
      .map(eventView),
    createdBy: personRef(c.createdById),
    createdAt: c.createdAt,
    permissions: { canEdit: perms.canEdit, canManage: perms.canManage },
    source: c.source ? { ...c.source, conversationName: mockReadableChannel(c.source.conversationId)?.name ?? null } : null,
    relief: reliefView(c, p),
  };
}

export function mentionsIn(text: string, p: ProjectRow) {
  const out: { id: string; handle: string; name: string }[] = [];
  for (const m of p.members) {
    const person = findPerson(m.personId);
    const handle = mentionHandle(person.name);
    if (new RegExp(`(^|\\s)@${handle}(?![\\p{L}\\p{N}])`, "u").test(text) && !out.some((o) => o.id === person.id)) {
      out.push({ id: person.id, handle, name: person.name });
    }
  }
  return out;
}

// ---------- Read access for other mocks ----------
//
// Home and the dashboard show cards and project health. They read them here,
// from the boards' live state, so a card added or moved on a board shows up
// there too. Other mocks never touch the rows above.

/** A project as other mocks see it. */
export interface MockProjectSnapshot {
  id: string;
  name: string;
  key: string;
  entityIds: EntityId[];
  status: "active" | "archived";
  /** In the order they were added; a project has at least one. */
  leadIds: string[];
  overseerId: string | null;
  memberIds: string[];
}

/** A card as other mocks see it. Archived cards are left out, as on the board. */
export interface MockCardSnapshot {
  id: string;
  ref: string;
  title: string;
  projectId: string;
  boardId: string;
  laneName: string;
  /** True when the card sits in a Done lane. */
  done: boolean;
  /** Dhaka day, "2026-11-19", or null. */
  dueOn: string | null;
  assigneeIds: string[];
  checklist: { done: number; total: number };
  commentCount: number;
}

/** Every project, archived ones included, in the order they were created. No permission check: callers filter. */
export function mockProjectsSnapshot(): MockProjectSnapshot[] {
  return db().projects.map((p) => ({
    id: p.id,
    name: p.name,
    key: p.key,
    entityIds: [...p.entityIds],
    status: p.status,
    leadIds: p.members.filter((m) => m.role === "lead").map((m) => m.personId),
    overseerId: p.members.find((m) => m.role === "overseer")?.personId ?? null,
    memberIds: p.members.map((m) => m.personId),
  }));
}

/** Every card that is not archived, board by board in lane and card order. No permission check: callers filter. */
export function mockCardsSnapshot(): MockCardSnapshot[] {
  const s = db();
  return s.boards.flatMap((b) =>
    boardLanes(b.id).flatMap((lane) =>
      laneCards(lane.id).map((c) => {
        const items = c.checklist.filter((i) => !i.deletedAt);
        return {
          id: c.id,
          ref: c.ref,
          title: c.title,
          projectId: c.projectId,
          boardId: c.boardId,
          laneName: lane.name,
          done: isFinishedLane(lane),
          dueOn: c.dueOn,
          assigneeIds: [...c.assigneeIds],
          checklist: { done: items.filter((i) => i.done).length, total: items.length },
          commentCount: c.comments.length,
        };
      }),
    ),
  );
}
