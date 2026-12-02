import type {
  ActivityEvent,
  ActivityKind,
  AttachmentInput,
  Board,
  CardCreateInput,
  CardDetail,
  CardLabel,
  CardMoveInput,
  CardSummary,
  CardUpdateInput,
  EntityId,
  Lane,
  Person,
  Project,
  ProjectCreateInput,
  ProjectFile,
  ProjectListQuery,
  ProjectPermissions,
  ProjectRole,
  ProjectUpdateInput,
} from "@big-brain/types";
import { dhakaDayKey, formatDate } from "@big-brain/shared";
import { ApiError } from "../errors";
import type { Http } from "../http";
import { qs } from "../http";
import { uploadFile } from "../files";
import { rememberBlob } from "../mock/blobs";
import { hoursFromNow, people, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, notFound, nowIso, viewer } from "../mock/transport";
import { mockReadableChannel } from "./chat";
import { httpCardChat, mockCardChat, type CardChatApi } from "./projects-chat";
import { httpProjectHub, mockProjectExtras, mockProjectHub, type ProjectHubApi } from "./projects-hub";
import { NEW_PROJECT_LABELS, NEW_PROJECT_LANES, PROJECT_EXTRAS, type LabelSeed, type LaneSeed } from "./projects-seed";

export interface ProjectsApi extends ProjectHubApi, CardChatApi {
  /** Projects the signed-in person may see: their own for Members, all for Admins and Superadmins. */
  list(query?: ProjectListQuery): Promise<Project[]>;
  get(id: string): Promise<Project>;
  /** Admin and Superadmin. Also creates the project's chat channel and first board. */
  create(input: ProjectCreateInput): Promise<Project>;
  /** Leads, the Overseer, Admins and Superadmins. */
  update(id: string, input: ProjectUpdateInput): Promise<Project>;
  archive(id: string): Promise<Project>;
  restore(id: string): Promise<Project>;
  addMember(id: string, personId: string, role?: ProjectRole): Promise<Project>;
  /** Making someone the Overseer turns the previous Overseer into a Member. */
  setMemberRole(id: string, personId: string, role: ProjectRole): Promise<Project>;
  removeMember(id: string, personId: string): Promise<Project>;

  /** A board with its lanes, open cards and labels. */
  board(boardId: string): Promise<Board>;
  addLane(boardId: string, name: string): Promise<Lane>;
  updateLane(laneId: string, input: { name?: string; wipLimit?: number | null }): Promise<Lane>;
  /** Moves a lane to `index` (from 0) and returns the board's lanes in order. */
  moveLane(laneId: string, index: number): Promise<Lane[]>;

  /** A card by id or by reference ("SCR-42"). */
  card(idOrRef: string): Promise<CardDetail>;
  createCard(boardId: string, input: CardCreateInput): Promise<CardSummary>;
  updateCard(cardId: string, input: CardUpdateInput): Promise<CardDetail>;
  moveCard(cardId: string, input: CardMoveInput): Promise<CardSummary>;
  archiveCard(cardId: string): Promise<CardSummary>;
  restoreCard(cardId: string): Promise<CardSummary>;
  watchCard(cardId: string, watching: boolean): Promise<CardDetail>;

  addChecklistItem(cardId: string, text: string): Promise<CardDetail>;
  updateChecklistItem(cardId: string, itemId: string, input: { text?: string; done?: boolean }): Promise<CardDetail>;
  moveChecklistItem(cardId: string, itemId: string, index: number): Promise<CardDetail>;
  removeChecklistItem(cardId: string, itemId: string): Promise<CardDetail>;

  /** Records an uploaded file on the card (metadata only; the file goes to R2 through a signed URL). */
  addAttachment(cardId: string, input: AttachmentInput): Promise<CardDetail>;
  addComment(cardId: string, text: string): Promise<CardDetail>;
  /** Only the author may edit a comment. */
  editComment(cardId: string, commentId: string, text: string): Promise<CardDetail>;

  /** Everything that happened in the project, newest first. */
  activity(projectId: string): Promise<ActivityEvent[]>;
  /** Files attached to the project's open cards, newest first. */
  files(projectId: string): Promise<ProjectFile[]>;
}

// ---------- Pure helpers (shared by the mock and tests) ----------

/** "Scriptor" -> "SCR", "Ledger Mobile" -> "LM", made unique against `taken` with a number. */
export function projectKey(name: string, taken: Iterable<string> = []): string {
  const words = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  let key = words.length === 0 ? "PRJ" : words.length === 1 ? words[0]!.slice(0, 3) : words.map((w) => w[0]).join("").slice(0, 3);
  key = key.toUpperCase();
  if (key.length < 2) key = `${key}X`;
  const used = new Set(taken);
  if (!used.has(key)) return key;
  for (let i = 2; ; i += 1) if (!used.has(`${key}${i}`)) return `${key}${i}`;
}

/** First word of a name that is not a title: "Dr Monir Uddin" -> "Monir". Used as the @mention handle. */
export function mentionHandle(name: string): string {
  const titles = new Set(["dr", "mr", "mrs", "ms", "md", "prof", "engr"]);
  const words = name.trim().split(/\s+/);
  return words.find((w) => !titles.has(w.replace(/\.$/, "").toLowerCase())) ?? words[0] ?? name;
}

/** Inserts `item` into `list` at `index` (clamped) after removing it, without mutating the list. */
export function placeAt<T>(list: readonly T[], item: T, index: number): T[] {
  const rest = list.filter((x) => x !== item);
  const at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), item, ...rest.slice(at)];
}

// ---------- Mock state ----------

interface MemberRow {
  personId: string;
  role: ProjectRole;
  addedAt: string;
}

interface ProjectRow {
  id: string;
  name: string;
  key: string;
  description: string;
  entityIds: EntityId[];
  status: "active" | "archived";
  members: MemberRow[];
  channelId: string;
  recentMessageCount: number;
  lastMessageAt: string | null;
  nextRef: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

interface BoardRow {
  id: string;
  projectId: string;
  name: string;
  labels: CardLabel[];
}

interface LaneRow {
  id: string;
  boardId: string;
  name: string;
  wipLimit: number | null;
  done: boolean;
  position: number;
}

interface ChecklistRow {
  id: string;
  text: string;
  done: boolean;
  doneById: string | null;
  doneAt: string | null;
  deletedAt: string | null;
}

interface AttachmentRow {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  uploadedById: string;
  uploadedAt: string;
  fileId?: string;
}

interface CommentRow {
  id: string;
  authorId: string;
  text: string;
  createdAt: string;
  editedAt: string | null;
}

interface CardRow {
  id: string;
  ref: string;
  projectId: string;
  boardId: string;
  laneId: string;
  position: number;
  title: string;
  description: string;
  labelIds: string[];
  assigneeIds: string[];
  startOn: string | null;
  dueOn: string | null;
  checklist: ChecklistRow[];
  attachments: AttachmentRow[];
  comments: CommentRow[];
  watcherIds: string[];
  createdById: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  /** The chat message the card was made from. */
  source?: { conversationId: string; messageId: string };
}

interface EventRow {
  id: string;
  projectId: string;
  cardId: string | null;
  kind: ActivityKind;
  actorId: string;
  summary: string;
  at: string;
}

interface State {
  projects: ProjectRow[];
  boards: BoardRow[];
  lanes: LaneRow[];
  cards: CardRow[];
  events: EventRow[];
  seq: number;
}

let state: State | null = null;

function db(): State {
  state ??= seed();
  return state;
}

/** Puts the mock back to its seed data. For tests. */
export function resetMockProjects(): void {
  state = null;
}

function nextId(prefix: string): string {
  const s = db();
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function dayFromNow(days: number): string {
  return dhakaDayKey(hoursFromNow(days * 24));
}

function seed(): State {
  const s: State = { projects: [], boards: [], lanes: [], cards: [], events: [], seq: 0 };
  let n = 0;
  const id = (prefix: string) => `${prefix}_s${(n += 1).toString(36)}`;
  const event = (e: Omit<EventRow, "id">) => s.events.push({ id: id("evt"), ...e });

  for (const base of projectSeeds) {
    const extra = PROJECT_EXTRAS[base.id];
    if (!extra) continue;
    const createdAt = hoursFromNow(-extra.createdHoursAgo);
    const memberIds = [...base.memberIds, ...(extra.extraMemberIds ?? [])];
    const archived = "archived" in base && base.archived === true;
    const project: ProjectRow = {
      id: base.id,
      name: base.name,
      key: extra.key,
      description: extra.description,
      entityIds: [base.entityId],
      status: archived ? "archived" : "active",
      channelId: base.channelId,
      recentMessageCount: extra.recentMessageCount,
      lastMessageAt: extra.lastMessageHoursAgo === null ? null : hoursFromNow(-extra.lastMessageHoursAgo),
      nextRef: Math.max(...extra.cards.map((c) => c.n)) + 1,
      members: memberIds.map((personId, i) => ({
        personId,
        role: personId === base.leadId ? "lead" : personId === extra.overseerId ? "overseer" : "member",
        addedAt: hoursFromNow(-extra.createdHoursAgo + i),
      })),
      createdAt,
      updatedAt: createdAt,
      archivedAt: archived ? hoursFromNow(-24 * 45) : null,
    };
    s.projects.push(project);
    const creator = hasLevel("admin", findPerson(base.leadId)) ? base.leadId : "usr_rafi";
    event({ projectId: project.id, cardId: null, kind: "project_created", actorId: creator, summary: `created the project ${project.name}`, at: createdAt });
    for (const m of project.members) {
      if (m.personId === creator) continue;
      event({ projectId: project.id, cardId: null, kind: "member_added", actorId: creator, summary: `added ${findPerson(m.personId).name} as ${roleWord(m.role)}`, at: m.addedAt });
    }
    if (archived) {
      event({ projectId: project.id, cardId: null, kind: "project_archived", actorId: "usr_tanvir", summary: "archived the project", at: project.archivedAt! });
    }

    const board: BoardRow = {
      id: `brd_${base.id.slice(4)}`,
      projectId: project.id,
      name: "Main board",
      labels: extra.labels.map((l) => ({ id: `lbl_${base.id.slice(4)}_${l.key}`, name: l.name, color: l.color })),
    };
    s.boards.push(board);
    const lanes = extra.lanes.map((l, i) => laneFrom(l, `lane_${base.id.slice(4)}_${i}`, board.id, i));
    s.lanes.push(...lanes);

    const positions = new Map<string, number>();
    for (const c of extra.cards) {
      const lane = lanes[c.lane]!;
      const position = positions.get(lane.id) ?? 0;
      positions.set(lane.id, position + 1);
      const by = c.by ?? base.leadId;
      const created = hoursFromNow(-(c.created ?? 24 * 10));
      const ref = `${extra.key}-${c.n}`;
      const card: CardRow = {
        id: `crd_${extra.key.toLowerCase()}${c.n}`,
        ref,
        projectId: project.id,
        boardId: board.id,
        laneId: lane.id,
        position,
        title: c.title,
        description: c.desc ?? "",
        labelIds: (c.labels ?? []).map((k) => `lbl_${base.id.slice(4)}_${k}`),
        assigneeIds: c.who ?? [],
        startOn: c.start === undefined ? null : dayFromNow(c.start),
        dueOn: c.due === undefined ? null : dayFromNow(c.due),
        checklist: (c.check ?? []).map(([text, done], i) => ({
          id: id("chk"),
          text,
          done,
          doneById: done ? (c.who?.[0] ?? by) : null,
          doneAt: done ? hoursFromNow(-(c.created ?? 240) / 2 + i) : null,
          deletedAt: null,
        })),
        attachments: (c.files ?? []).map(([name, kb, mimeType, who, ago]) => ({
          id: id("att"),
          name,
          sizeBytes: kb * 1024,
          mimeType,
          uploadedById: who,
          uploadedAt: hoursFromNow(-ago),
        })),
        comments: (c.comments ?? []).map(([who, ago, text]) => ({ id: id("cmt"), authorId: who, text, createdAt: hoursFromNow(-ago), editedAt: null })),
        watcherIds: c.watch ?? [],
        createdById: by,
        createdAt: created,
        updatedAt: created,
        archivedAt: null,
      };
      s.cards.push(card);
      const ev = (kind: ActivityKind, actorId: string, summary: string, at: string) =>
        event({ projectId: project.id, cardId: card.id, kind, actorId, summary, at });
      ev("card_created", by, `added this card to ${lanes[0]!.name}`, created);
      if (card.assigneeIds.length > 0) {
        ev("card_assigned", by, `assigned ${card.assigneeIds.map((p) => findPerson(p).name).join(" and ")}`, shift(created, 0.1));
      }
      if (card.dueOn) ev("card_dates", by, `set the due date to ${formatDate(`${card.dueOn}T06:00:00Z`)}`, shift(created, 0.2));
      if (c.lane > 0) {
        const at = shift(created, Math.min((c.created ?? 240) * 0.6, 72));
        ev("card_moved", card.assigneeIds[0] ?? by, `moved this card from ${lanes[0]!.name} to ${lane.name}`, at);
        card.updatedAt = at;
      }
      for (const a of card.attachments) ev("attachment_added", a.uploadedById, `attached ${a.name}`, a.uploadedAt);
      for (const m of card.comments) ev("comment_added", m.authorId, "commented on this card", m.createdAt);
      for (const item of card.checklist) {
        if (item.done && item.doneAt) ev("checklist", item.doneById ?? by, `completed ${item.text}`, item.doneAt);
      }
    }
    const last = s.events.filter((e) => e.projectId === project.id).reduce((a, e) => (e.at > a ? e.at : a), createdAt);
    project.updatedAt = last;
  }
  s.seq = n;
  return s;
}

function laneFrom(l: LaneSeed, laneId: string, boardId: string, position: number): LaneRow {
  return { id: laneId, boardId, name: l.name, wipLimit: l.wipLimit ?? null, done: l.done ?? false, position };
}

function labelFrom(l: LabelSeed, boardId: string): CardLabel {
  return { id: `lbl_${boardId.slice(4)}_${l.key}`, name: l.name, color: l.color };
}

function shift(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * 3_600_000).toISOString();
}

function findPerson(id: string): Person {
  const p = people.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown person ${id}`);
  return p;
}

function roleWord(role: ProjectRole): string {
  return role === "lead" ? "Lead" : role === "overseer" ? "Overseer" : "Member";
}

function todayKey(): string {
  return dhakaDayKey(Date.now());
}

// ---------- Access ----------

function permissionsFor(p: ProjectRow, who: Person = viewer()): ProjectPermissions & { canSee: boolean } {
  const member = p.members.find((m) => m.personId === who.id);
  const admin = hasLevel("admin", who);
  const canSee = admin || Boolean(member);
  const canManage = admin || member?.role === "lead" || member?.role === "overseer";
  return { canSee, canEdit: canSee && p.status === "active", canManage };
}

function projectRow(id: string): ProjectRow {
  return db().projects.find((p) => p.id === id) ?? notFound("That project");
}

function requireSee(p: ProjectRow): void {
  if (!permissionsFor(p).canSee) {
    throw new ApiError("forbidden", "You are not a member of this project. Ask its Lead to add you if you need it.", 403);
  }
}

function requireEdit(p: ProjectRow): void {
  requireSee(p);
  if (p.status === "archived") conflict("This project is archived. Restore it to make changes.");
}

function requireManage(p: ProjectRow): void {
  requireSee(p);
  if (!permissionsFor(p).canManage) {
    throw new ApiError("forbidden", "Only the project's Leads, its Overseer and Admins can change its settings.", 403);
  }
}

function boardRow(id: string): BoardRow {
  return db().boards.find((b) => b.id === id) ?? notFound("That board");
}

function laneRow(id: string): LaneRow {
  return db().lanes.find((l) => l.id === id) ?? notFound("That lane");
}

function cardRow(idOrRef: string): CardRow {
  const key = idOrRef.trim();
  return db().cards.find((c) => c.id === key || c.ref.toLowerCase() === key.toLowerCase()) ?? notFound("That card");
}

// ---------- Views ----------

function projectView(p: ProjectRow): Project {
  const s = db();
  const today = todayKey();
  const open = s.cards.filter((c) => c.projectId === p.id && !c.archivedAt);
  const doneLanes = new Set(s.lanes.filter((l) => l.done).map((l) => l.id));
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

function laneView(l: LaneRow): Lane {
  return { id: l.id, boardId: l.boardId, name: l.name, wipLimit: l.wipLimit, done: l.done };
}

function boardLanes(boardId: string): LaneRow[] {
  return db()
    .lanes.filter((l) => l.boardId === boardId)
    .sort((a, b) => a.position - b.position);
}

function laneCards(laneId: string): CardRow[] {
  return db()
    .cards.filter((c) => c.laneId === laneId && !c.archivedAt)
    .sort((a, b) => a.position - b.position);
}

function cardSummary(c: CardRow): CardSummary {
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
    assignees: c.assigneeIds.map(personRef),
    startOn: c.startOn,
    dueOn: c.dueOn,
    done: lane.done,
    checklist: { done: items.filter((i) => i.done).length, total: items.length },
    commentCount: c.comments.length,
    attachmentCount: c.attachments.length,
    watching: c.watcherIds.includes(viewer().id),
    archivedAt: c.archivedAt,
    updatedAt: c.updatedAt,
  };
}

function eventView(e: EventRow): ActivityEvent {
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
function newest<T extends { at: string }>(a: T, b: T): number {
  return b.at.localeCompare(a.at);
}

function cardDetail(c: CardRow): CardDetail {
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
  };
}

function mentionsIn(text: string, p: ProjectRow) {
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
          done: lane.done,
          dueOn: c.dueOn,
          assigneeIds: [...c.assigneeIds],
          checklist: { done: items.filter((i) => i.done).length, total: items.length },
          commentCount: c.comments.length,
        };
      }),
    ),
  );
}

// ---------- Writes ----------

function record(p: ProjectRow, kind: ActivityKind, summary: string, card: CardRow | null = null): void {
  const at = nowIso();
  db().events.push({ id: nextId("evt"), projectId: p.id, cardId: card?.id ?? null, kind, actorId: viewer().id, summary, at });
  p.updatedAt = at;
  if (card) card.updatedAt = at;
}

function cleanName(raw: string | undefined, what: string, max = 80): string {
  const name = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!name) invalid(`Type a ${what}.`, { field: what });
  if (name.length > max) invalid(`Keep the ${what} to ${max} characters or fewer.`, { field: what });
  return name;
}

function checkEntities(ids: EntityId[] | undefined): EntityId[] {
  const list = [...new Set(ids ?? [])].filter((e): e is EntityId => e === "solutions" || e === "lab");
  if (list.length === 0) invalid("Choose Company, Lab or both.", { field: "entityIds" });
  return list;
}

function activePerson(id: string, what = "That person"): Person {
  const p = people.find((x) => x.id === id);
  if (!p) notFound(what);
  if (p.status === "deactivated") invalid(`${p.name} is deactivated and cannot join projects.`);
  return p;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function checkDate(value: string | null | undefined, field: string): string | null | undefined {
  if (value === undefined || value === null || value === "") return value === "" ? null : value;
  if (!DATE_RE.test(value) || Number.isNaN(Date.parse(value))) invalid("Enter a date like 20 Nov 2026.", { field });
  return value;
}

function createProject(input: ProjectCreateInput): Project {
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

function updateProject(id: string, input: ProjectUpdateInput): Project {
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

function setStatus(id: string, status: "active" | "archived"): Project {
  const p = projectRow(id);
  requireManage(p);
  if (p.status === status) return projectView(p);
  p.status = status;
  p.archivedAt = status === "archived" ? nowIso() : null;
  record(p, status === "archived" ? "project_archived" : "project_restored", status === "archived" ? "archived the project" : "restored the project");
  return projectView(p);
}

function addMember(id: string, personId: string, role: ProjectRole = "member"): Project {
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

function demoteOverseer(p: ProjectRow): void {
  for (const m of p.members) if (m.role === "overseer") m.role = "member";
}

function setMemberRole(id: string, personId: string, role: ProjectRole): Project {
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

function removeMember(id: string, personId: string): Project {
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

function boardView(b: BoardRow): Board {
  const p = projectRow(b.projectId);
  requireSee(p);
  const view = projectView(p);
  const lanes = boardLanes(b.id);
  return {
    id: b.id,
    name: b.name,
    project: { id: view.id, name: view.name, key: view.key, entityIds: view.entityIds, status: view.status, members: view.members, permissions: view.permissions },
    lanes: lanes.map(laneView),
    cards: lanes.flatMap((l) => laneCards(l.id)).map(cardSummary),
    labels: b.labels.map((l) => ({ ...l })),
  };
}

function addLane(boardId: string, rawName: string): Lane {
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

function renumberLanes(order: LaneRow[]): void {
  order.forEach((l, i) => {
    l.position = i;
  });
}

function updateLane(laneId: string, input: { name?: string; wipLimit?: number | null }): Lane {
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

function moveLane(laneId: string, index: number): Lane[] {
  const lane = laneRow(laneId);
  const p = projectRow(boardRow(lane.boardId).projectId);
  requireEdit(p);
  const order = placeAt(boardLanes(lane.boardId), lane, index);
  renumberLanes(order);
  record(p, "lane_updated", `moved the lane ${lane.name} to position ${order.indexOf(lane) + 1}`);
  return order.map(laneView);
}

/** The server's rule: the message must be in a conversation of the card's own project that the viewer can read. */
function checkedSource(projectId: string, source: { conversationId: string; messageId: string }) {
  const channel = mockReadableChannel(source.conversationId);
  if (!channel) throw new ApiError("forbidden", "You cannot read that conversation, so you cannot make a card from it.", 403);
  if (channel.projectId !== projectId) invalid("Make a card only from a message in this project's channel.");
  return source;
}

function createCard(boardId: string, input: CardCreateInput): CardSummary {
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

/** What a meeting's action item becomes in the mock: the card, as the server builds it (see mockMeetingCards). */
export interface MockMeetingCardInput {
  /** A lane of this project's board; the board's first lane when left out. */
  listId?: string;
  title: string;
  description: string;
  dueOn: string | null;
  /** Kept only when they are a member of the project. */
  assigneeId: string | null;
}

/** Adds a card for the viewer, who must be able to edit the project (a member, an Admin or a Superadmin). */
export function mockMakeCardFor(projectId: string, input: MockMeetingCardInput): { id: string; ref: string; projectId: string } {
  const p = projectRow(projectId);
  requireEdit(p);
  const boards = db().boards.filter((b) => b.projectId === p.id);
  const lane = input.listId
    ? (db().lanes.find((l) => l.id === input.listId && boards.some((b) => b.id === l.boardId)) ?? invalid("Choose a lane on this project's board."))
    : boards.flatMap((b) => boardLanes(b.id))[0];
  if (!lane) conflict("This project has no lane to add a card to.");
  const made = createCard(lane.boardId, { laneId: lane.id, title: input.title, description: input.description });
  const card = cardRow(made.id);
  card.dueOn = input.dueOn;
  if (input.assigneeId && p.members.some((m) => m.personId === input.assigneeId)) {
    card.assigneeIds = [input.assigneeId];
    if (!card.watcherIds.includes(input.assigneeId)) card.watcherIds.push(input.assigneeId);
  }
  return { id: card.id, ref: card.ref, projectId: p.id };
}

/** A card's reference and project, for people who can open the project; null otherwise. */
export function mockCardRef(cardId: string): { id: string; ref: string; projectId: string } | null {
  const card = db().cards.find((c) => c.id === cardId);
  const p = card && db().projects.find((x) => x.id === card.projectId);
  return card && p && permissionsFor(p).canSee ? { id: card.id, ref: card.ref, projectId: card.projectId } : null;
}

/** True when the viewer can add cards to the project: a member, an Admin or a Superadmin, and it is not archived. */
export function mockCanMakeCards(projectId: string): boolean {
  const p = db().projects.find((x) => x.id === projectId);
  return Boolean(p && permissionsFor(p).canEdit);
}

function editableCard(cardId: string): { card: CardRow; project: ProjectRow } {
  const card = cardRow(cardId);
  const project = projectRow(card.projectId);
  requireEdit(project);
  return { card, project };
}

function dateWords(day: string): string {
  return formatDate(`${day}T06:00:00Z`);
}

function updateCard(cardId: string, input: CardUpdateInput): CardDetail {
  const { card, project } = editableCard(cardId);
  if (card.archivedAt) conflict("This card is archived. Restore it to make changes.");
  const log = (kind: ActivityKind, summary: string) => record(project, kind, summary, card);

  if (input.title !== undefined) {
    const title = cleanName(input.title, "card title", 200);
    if (title !== card.title) {
      card.title = title;
      log("card_updated", `renamed this card to ${title}`);
    }
  }
  if (input.description !== undefined && input.description !== card.description) {
    if (input.description.length > 10_000) invalid("Keep the description to 10,000 characters or fewer.", { field: "description" });
    card.description = input.description;
    log("card_updated", input.description.trim() ? "updated the description" : "cleared the description");
  }
  const startOn = checkDate(input.startOn, "startOn");
  const dueOn = checkDate(input.dueOn, "dueOn");
  const nextStart = startOn === undefined ? card.startOn : startOn;
  const nextDue = dueOn === undefined ? card.dueOn : dueOn;
  if (nextStart && nextDue && nextStart > nextDue) invalid("Set the start date on or before the due date.", { field: startOn !== undefined ? "startOn" : "dueOn" });
  if (startOn !== undefined && startOn !== card.startOn) {
    card.startOn = startOn;
    log("card_dates", startOn ? `set the start date to ${dateWords(startOn)}` : "removed the start date");
  }
  if (dueOn !== undefined && dueOn !== card.dueOn) {
    card.dueOn = dueOn;
    log("card_dates", dueOn ? `set the due date to ${dateWords(dueOn)}` : "removed the due date");
  }
  if (input.assigneeIds !== undefined) {
    const next = [...new Set(input.assigneeIds)];
    for (const id of next) {
      if (!project.members.some((m) => m.personId === id)) invalid("Assign only people who are members of this project.", { field: "assigneeIds" });
    }
    const added = next.filter((id) => !card.assigneeIds.includes(id));
    const removed = card.assigneeIds.filter((id) => !next.includes(id));
    card.assigneeIds = next;
    if (added.length) log("card_assigned", `assigned ${added.map((id) => findPerson(id).name).join(" and ")}`);
    if (removed.length) log("card_assigned", `unassigned ${removed.map((id) => findPerson(id).name).join(" and ")}`);
    // Assignees watch the card so they hear about changes.
    for (const id of added) if (!card.watcherIds.includes(id)) card.watcherIds.push(id);
  }
  if (input.labelIds !== undefined) {
    const board = boardRow(card.boardId);
    const next = [...new Set(input.labelIds)];
    for (const id of next) if (!board.labels.some((l) => l.id === id)) invalid("Choose labels from this board.", { field: "labelIds" });
    const name = (id: string) => board.labels.find((l) => l.id === id)?.name ?? id;
    const added = next.filter((id) => !card.labelIds.includes(id));
    const removed = card.labelIds.filter((id) => !next.includes(id));
    card.labelIds = next;
    if (added.length) log("card_labels", `added the label ${added.map(name).join(" and ")}`);
    if (removed.length) log("card_labels", `removed the label ${removed.map(name).join(" and ")}`);
  }
  return cardDetail(card);
}

function moveCard(cardId: string, input: CardMoveInput): CardSummary {
  const { card, project } = editableCard(cardId);
  if (card.archivedAt) conflict("This card is archived. Restore it to move it.");
  const target = laneRow(input.laneId);
  if (target.boardId !== card.boardId) invalid("Move cards only between lanes on the same board.");
  const from = laneRow(card.laneId);
  const order = placeAt(laneCards(target.id), card, input.index);
  card.laneId = target.id;
  order.forEach((c, i) => {
    c.position = i;
  });
  if (from.id !== target.id) {
    laneCards(from.id).forEach((c, i) => {
      c.position = i;
    });
    record(project, "card_moved", `moved this card from ${from.name} to ${target.name}`, card);
  } else {
    card.updatedAt = nowIso();
  }
  return cardSummary(card);
}

function setCardArchived(cardId: string, archived: boolean): CardSummary {
  const { card, project } = editableCard(cardId);
  if (Boolean(card.archivedAt) === archived) return cardSummary(card);
  card.archivedAt = archived ? nowIso() : null;
  record(project, archived ? "card_archived" : "card_restored", archived ? "archived this card" : "restored this card", card);
  return cardSummary(card);
}

function watchCard(cardId: string, watching: boolean): CardDetail {
  const card = cardRow(cardId);
  requireSee(projectRow(card.projectId));
  const me = viewer().id;
  card.watcherIds = watching ? [...new Set([...card.watcherIds, me])] : card.watcherIds.filter((id) => id !== me);
  return cardDetail(card);
}

function liveItems(card: CardRow): ChecklistRow[] {
  return card.checklist.filter((i) => !i.deletedAt);
}

function checklistItem(card: CardRow, itemId: string): ChecklistRow {
  return liveItems(card).find((i) => i.id === itemId) ?? notFound("That checklist item");
}

function addChecklistItem(cardId: string, text: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const clean = cleanName(text, "checklist item", 200);
  card.checklist.push({ id: nextId("chk"), text: clean, done: false, doneById: null, doneAt: null, deletedAt: null });
  record(project, "checklist", `added ${clean} to the checklist`, card);
  return cardDetail(card);
}

function updateChecklistItem(cardId: string, itemId: string, input: { text?: string; done?: boolean }): CardDetail {
  const { card, project } = editableCard(cardId);
  const item = checklistItem(card, itemId);
  if (input.text !== undefined) {
    const clean = cleanName(input.text, "checklist item", 200);
    if (clean !== item.text) {
      record(project, "checklist", `renamed the checklist item ${item.text} to ${clean}`, card);
      item.text = clean;
    }
  }
  if (input.done !== undefined && input.done !== item.done) {
    item.done = input.done;
    item.doneById = input.done ? viewer().id : null;
    item.doneAt = input.done ? nowIso() : null;
    record(project, "checklist", input.done ? `completed ${item.text}` : `marked ${item.text} as not done`, card);
  }
  return cardDetail(card);
}

function moveChecklistItem(cardId: string, itemId: string, index: number): CardDetail {
  const { card } = editableCard(cardId);
  const item = checklistItem(card, itemId);
  const live = placeAt(liveItems(card), item, index);
  card.checklist = [...live, ...card.checklist.filter((i) => i.deletedAt)];
  card.updatedAt = nowIso();
  return cardDetail(card);
}

function removeChecklistItem(cardId: string, itemId: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const item = checklistItem(card, itemId);
  item.deletedAt = nowIso();
  record(project, "checklist", `removed ${item.text} from the checklist`, card);
  return cardDetail(card);
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

function addAttachment(cardId: string, input: AttachmentInput): CardDetail {
  const { card, project } = editableCard(cardId);
  const name = cleanName(input.name, "file name", 200);
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) invalid("That file is empty. Choose another file.");
  if (input.sizeBytes > MAX_FILE_BYTES) invalid("Files can be up to 25 MB. Compress it or share a link instead.");
  card.attachments.push({
    id: nextId("att"),
    name,
    sizeBytes: Math.round(input.sizeBytes),
    mimeType: input.mimeType || "application/octet-stream",
    uploadedById: viewer().id,
    uploadedAt: nowIso(),
    ...(input.file ? { fileId: rememberBlob(input.file) } : {}),
  });
  record(project, "attachment_added", `attached ${name}`, card);
  return cardDetail(card);
}

function addComment(cardId: string, text: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const clean = text.trim();
  if (!clean) invalid("Write a comment before sending.", { field: "text" });
  if (clean.length > 5000) invalid("Keep comments to 5,000 characters or fewer.", { field: "text" });
  card.comments.push({ id: nextId("cmt"), authorId: viewer().id, text: clean, createdAt: nowIso(), editedAt: null });
  if (!card.watcherIds.includes(viewer().id)) card.watcherIds.push(viewer().id);
  record(project, "comment_added", "commented on this card", card);
  return cardDetail(card);
}

function editComment(cardId: string, commentId: string, text: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const comment = card.comments.find((c) => c.id === commentId) ?? notFound("That comment");
  if (comment.authorId !== viewer().id) throw new ApiError("forbidden", "You can edit only your own comments.", 403);
  const clean = text.trim();
  if (!clean) invalid("Write a comment before saving.", { field: "text" });
  if (clean !== comment.text) {
    comment.text = clean;
    comment.editedAt = nowIso();
    record(project, "comment_added", "edited a comment", card);
  }
  return cardDetail(card);
}

function listProjects(query: ProjectListQuery = {}): Project[] {
  const status = query.status ?? "active";
  const search = (query.search ?? "").trim().toLowerCase();
  return db()
    .projects.filter((p) => permissionsFor(p).canSee)
    .filter((p) => status === "all" || p.status === status)
    .filter((p) => !query.entity || query.entity === "all" || p.entityIds.includes(query.entity))
    .filter((p) => !search || `${p.name} ${p.key} ${p.description}`.toLowerCase().includes(search))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(projectView);
}

function projectActivity(projectId: string): ActivityEvent[] {
  const p = projectRow(projectId);
  requireSee(p);
  return db()
    .events.filter((e) => e.projectId === p.id)
    .reverse()
    .sort(newest)
    .slice(0, 100)
    .map(eventView);
}

function projectFiles(projectId: string): ProjectFile[] {
  const p = projectRow(projectId);
  requireSee(p);
  return db()
    .cards.filter((c) => c.projectId === p.id && !c.archivedAt)
    .flatMap((c) =>
      c.attachments.map<ProjectFile>((a) => ({
        id: a.id,
        name: a.name,
        sizeBytes: a.sizeBytes,
        mimeType: a.mimeType,
        uploadedBy: personRef(a.uploadedById),
        uploadedAt: a.uploadedAt,
        ...(a.fileId ? { fileId: a.fileId } : {}),
        card: { id: c.id, ref: c.ref, title: c.title, boardId: c.boardId },
      })),
    )
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export function mockProjectsApi(): ProjectsApi {
  return {
    ...mockCardChat((projectId, cardId) => {
      const p = projectRow(projectId);
      requireSee(p);
      const card = cardRow(cardId);
      if (card.projectId !== p.id) notFound("That card");
      return { projectId: p.id, ref: card.ref, title: card.title };
    }),
    ...mockProjectHub((id) => {
      const p = projectRow(id);
      requireSee(p);
      return { id: p.id, key: p.key, memberIds: p.members.map((m) => m.personId) };
    }),
    list: (query) => mockList(() => listProjects(query), () => []),
    get: (id) =>
      mockRead(() => {
        const p = projectRow(id);
        requireSee(p);
        return projectView(p);
      }),
    create: (input) => mockWrite(() => createProject(input)),
    update: (id, input) => mockWrite(() => updateProject(id, input)),
    archive: (id) => mockWrite(() => setStatus(id, "archived")),
    restore: (id) => mockWrite(() => setStatus(id, "active")),
    addMember: (id, personId, role) => mockWrite(() => addMember(id, personId, role)),
    setMemberRole: (id, personId, role) => mockWrite(() => setMemberRole(id, personId, role)),
    removeMember: (id, personId) => mockWrite(() => removeMember(id, personId)),

    // "Empty lists" shows the board's lanes with no cards.
    board: (boardId) =>
      mockList(
        () => boardView(boardRow(boardId)),
        () => ({ ...boardView(boardRow(boardId)), cards: [] }),
      ),
    addLane: (boardId, name) => mockWrite(() => addLane(boardId, name)),
    updateLane: (laneId, input) => mockWrite(() => updateLane(laneId, input)),
    moveLane: (laneId, index) => mockWrite(() => moveLane(laneId, index)),

    card: (idOrRef) =>
      mockRead(() => {
        const card = cardRow(idOrRef);
        requireSee(projectRow(card.projectId));
        return cardDetail(card);
      }),
    createCard: (boardId, input) => mockWrite(() => createCard(boardId, input)),
    updateCard: (cardId, input) => mockWrite(() => updateCard(cardId, input)),
    moveCard: (cardId, input) => mockWrite(() => moveCard(cardId, input)),
    archiveCard: (cardId) => mockWrite(() => setCardArchived(cardId, true)),
    restoreCard: (cardId) => mockWrite(() => setCardArchived(cardId, false)),
    watchCard: (cardId, watching) => mockWrite(() => watchCard(cardId, watching)),

    addChecklistItem: (cardId, text) => mockWrite(() => addChecklistItem(cardId, text)),
    updateChecklistItem: (cardId, itemId, input) => mockWrite(() => updateChecklistItem(cardId, itemId, input)),
    moveChecklistItem: (cardId, itemId, index) => mockWrite(() => moveChecklistItem(cardId, itemId, index)),
    removeChecklistItem: (cardId, itemId) => mockWrite(() => removeChecklistItem(cardId, itemId)),

    addAttachment: (cardId, input) => mockWrite(() => addAttachment(cardId, input)),
    addComment: (cardId, text) => mockWrite(() => addComment(cardId, text)),
    editComment: (cardId, commentId, text) => mockWrite(() => editComment(cardId, commentId, text)),

    activity: (projectId) => mockList(() => projectActivity(projectId), () => []),
    files: (projectId) => mockList(() => projectFiles(projectId), () => []),
  };
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

export function httpProjectsApi(http: Http): ProjectsApi {
  const items = <T>(p: Promise<{ items: T[] }>) => p.then((r) => r.items);
  return {
    ...httpProjectHub(http),
    ...httpCardChat(http),
    list: (query = {}) => items(http.get(`/v1/projects${qs({ entity: query.entity, status: query.status, q: query.search })}`)),
    get: (id) => http.get(`/v1/projects/${enc(id)}`),
    create: (input) => http.post("/v1/projects", input),
    update: (id, input) => http.patch(`/v1/projects/${enc(id)}`, input),
    archive: (id) => http.post(`/v1/projects/${enc(id)}/archive`),
    restore: (id) => http.post(`/v1/projects/${enc(id)}/restore`),
    addMember: (id, personId, role = "member") => http.post(`/v1/projects/${enc(id)}/members`, { personId, role }),
    setMemberRole: (id, personId, role) => http.patch(`/v1/projects/${enc(id)}/members/${enc(personId)}`, { role }),
    removeMember: (id, personId) => http.delete(`/v1/projects/${enc(id)}/members/${enc(personId)}`),

    board: (boardId) => http.get(`/v1/boards/${enc(boardId)}`),
    addLane: (boardId, name) => http.post(`/v1/boards/${enc(boardId)}/lists`, { name }),
    updateLane: (laneId, input) => http.patch(`/v1/lists/${enc(laneId)}`, input),
    moveLane: (laneId, index) => items(http.post(`/v1/lists/${enc(laneId)}/move`, { index })),

    card: (idOrRef) => http.get(`/v1/cards/${enc(idOrRef)}`),
    createCard: (boardId, input) => http.post(`/v1/lists/${enc(input.laneId)}/cards`, { boardId, title: input.title }),
    updateCard: (cardId, input) => http.patch(`/v1/cards/${enc(cardId)}`, input),
    moveCard: (cardId, input) => http.post(`/v1/cards/${enc(cardId)}/move`, { listId: input.laneId, position: input.index }),
    archiveCard: (cardId) => http.delete(`/v1/cards/${enc(cardId)}`),
    restoreCard: (cardId) => http.post(`/v1/cards/${enc(cardId)}/restore`),
    watchCard: (cardId, watching) =>
      watching ? http.post(`/v1/cards/${enc(cardId)}/watchers`) : http.delete(`/v1/cards/${enc(cardId)}/watchers`),

    addChecklistItem: (cardId, text) => http.post(`/v1/cards/${enc(cardId)}/checklists`, { text }),
    updateChecklistItem: (_cardId, itemId, input) => http.patch(`/v1/checklist-items/${enc(itemId)}`, input),
    moveChecklistItem: (_cardId, itemId, index) => http.patch(`/v1/checklist-items/${enc(itemId)}`, { position: index }),
    removeChecklistItem: (_cardId, itemId) => http.delete(`/v1/checklist-items/${enc(itemId)}`),

    addAttachment: async (cardId, input) => {
      const { file, ...meta } = input;
      // Bytes first (signed upload), then the attachment record points at the stored file.
      const fileId = file ? await uploadFile(http, file, { name: input.name, ownerModule: "card" }) : undefined;
      return http.post(`/v1/cards/${enc(cardId)}/attachments`, fileId ? { ...meta, fileId } : meta);
    },
    addComment: (cardId, text) => http.post(`/v1/cards/${enc(cardId)}/comments`, { text }),
    editComment: (cardId, commentId, text) => http.patch(`/v1/cards/${enc(cardId)}/comments/${enc(commentId)}`, { text }),

    activity: (projectId) => items(http.get(`/v1/projects/${enc(projectId)}/activity`)),
    files: (projectId) => items(http.get(`/v1/projects/${enc(projectId)}/files`)),
  };
}
