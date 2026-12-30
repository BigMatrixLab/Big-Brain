import type { ActivityKind, CardLabel, CardPriority, EntityId, Person, ProjectRole } from "@big-brain/types";
import { dhakaDayKey, formatDate } from "@big-brain/shared";
import { hoursFromNow, people, projectSeeds } from "../mock/fixtures";
import { hasLevel } from "../mock/transport";
import { PROJECT_EXTRAS, type LabelSeed, type LaneSeed } from "./projects-seed";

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

export interface MemberRow {
  personId: string;
  role: ProjectRole;
  addedAt: string;
}

export interface ProjectRow {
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

export interface BoardRow {
  id: string;
  projectId: string;
  name: string;
  labels: CardLabel[];
}

export interface LaneRow {
  id: string;
  boardId: string;
  name: string;
  wipLimit: number | null;
  done: boolean;
  position: number;
}

export interface ChecklistRow {
  id: string;
  text: string;
  done: boolean;
  doneById: string | null;
  doneAt: string | null;
  deletedAt: string | null;
}

/** A project file (the Files tab). Card attachments point at one; the same file can sit on many cards. */
export interface ProjectFileRow {
  id: string;
  projectId: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  uploadedById: string;
  uploadedAt: string;
  fileId?: string;
  deletedAt: string | null;
}

/** A folder of a project's Files tab. */
export interface ProjectFolderRow {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
}

/** A project file on one card: who put it there and when. Removing it takes the row off the card. */
export interface AttachmentRow {
  id: string;
  projectFileId: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  uploadedById: string;
  uploadedAt: string;
  fileId?: string;
}

export interface CommentRow {
  id: string;
  authorId: string;
  text: string;
  createdAt: string;
  editedAt: string | null;
}

export interface CardRow {
  id: string;
  ref: string;
  projectId: string;
  boardId: string;
  laneId: string;
  position: number;
  title: string;
  description: string;
  labelIds: string[];
  priority: CardPriority;
  assigneeIds: string[];
  /** Who assigned each person, by person id. */
  assignedBy?: Record<string, string>;
  /** Open requests to be taken off the card. */
  relief?: { id: string; personId: string; reason: string; askedAt: string }[];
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

export interface EventRow {
  id: string;
  projectId: string;
  cardId: string | null;
  kind: ActivityKind;
  actorId: string;
  summary: string;
  at: string;
}

export interface State {
  projects: ProjectRow[];
  boards: BoardRow[];
  lanes: LaneRow[];
  cards: CardRow[];
  files: ProjectFileRow[];
  /** The Files tab's folders, shared by each project. */
  folders: ProjectFolderRow[];
  /** Which folder a file or document sits in: `projectId|kind:id` to the folder id. No entry: the top level. */
  placements: Map<string, string>;
  events: EventRow[];
  seq: number;
}

export let state: State | null = null;

export function db(): State {
  state ??= seed();
  return state;
}

/** Puts the mock back to its seed data. For tests. */
export function resetMockProjects(): void {
  state = null;
}

export function nextId(prefix: string): string {
  const s = db();
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function dayFromNow(days: number): string {
  return dhakaDayKey(hoursFromNow(days * 24));
}

export function seed(): State {
  const s: State = { projects: [], boards: [], lanes: [], cards: [], files: [], folders: [], placements: new Map(), events: [], seq: 0 };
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
        priority: c.pri ?? "low",
        assigneeIds: c.who ?? [],
        assignedBy: Object.fromEntries((c.who ?? []).map((w) => [w, by])),
        ...(ref === "SCR-33" ? { relief: [{ id: "rlf_demo", personId: "usr_misbah", reason: "Export to PDF takes the whole week, and I cannot finish both in time.", askedAt: hoursFromNow(-5) }] } : {}),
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
          projectFileId: "",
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
      // Each seeded attachment is a project file of its own, named after it (so the other seed ids stay put).
      for (const a of card.attachments) {
        a.projectFileId = `pfl_${a.id.slice(4)}`;
        s.files.push({ id: a.projectFileId, projectId: project.id, name: a.name, sizeBytes: a.sizeBytes, mimeType: a.mimeType, uploadedById: a.uploadedById, uploadedAt: a.uploadedAt, deletedAt: null });
      }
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

export function laneFrom(l: LaneSeed, laneId: string, boardId: string, position: number): LaneRow {
  return { id: laneId, boardId, name: l.name, wipLimit: l.wipLimit ?? null, done: l.done ?? false, position };
}

export function labelFrom(l: LabelSeed, boardId: string): CardLabel {
  return { id: `lbl_${boardId.slice(4)}_${l.key}`, name: l.name, color: l.color };
}

export function shift(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * 3_600_000).toISOString();
}

export function findPerson(id: string): Person {
  const p = people.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown person ${id}`);
  return p;
}

export function roleWord(role: ProjectRole): string {
  return role === "lead" ? "Lead" : role === "overseer" ? "Overseer" : "Member";
}

export function todayKey(): string {
  return dhakaDayKey(Date.now());
}
