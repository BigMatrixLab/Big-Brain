import type { ChatCardLink, ActivityEvent, ActivityKind, AttachmentInput, CardDetail, CardMoveInput, CardSummary, CardUpdateInput, Project, ProjectFile, ProjectListQuery } from "@big-brain/types";
import { formatDate, isFinishedLane } from "@big-brain/shared";
import { ApiError } from "../errors";
import { rememberBlob } from "../mock/blobs";
import { people, personRef } from "../mock/fixtures";
import { mockOrdered } from "../mock/personal-order";
import { conflict, hasLevel, invalid, notFound, nowIso, viewer } from "../mock/transport";
import { type CardRow, type ChecklistRow, type ProjectFileRow, type ProjectRow, db, findPerson, nextId, placeAt } from "./projects-mock-data";
import { boardLanes, boardRow, boundToCard, cardDetail, cardRow, cardSummary, eventView, laneCards, laneRow, newest, permissionsFor, projectRow, projectView, requireEdit, requireSee } from "./projects-mock-views";
import { checkDate, cleanName, createCard, record } from "./projects-mock-writes";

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
    card.assignedBy = { [input.assigneeId]: viewer().id };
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

export function editableCard(cardId: string): { card: CardRow; project: ProjectRow } {
  const card = cardRow(cardId);
  const project = projectRow(card.projectId);
  requireEdit(project);
  return { card, project };
}

export function dateWords(day: string): string {
  return formatDate(`${day}T06:00:00Z`);
}

export function updateCard(cardId: string, input: CardUpdateInput): CardDetail {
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
    if (removed.includes(viewer().id) && boundToCard(card, project) && !cardSummary(card).done) {
      conflict("Someone else assigned you, so you cannot take yourself off this card. Ask for relief on the card instead.");
    }
    card.assigneeIds = next;
    card.assignedBy = { ...card.assignedBy, ...Object.fromEntries(added.map((id) => [id, viewer().id])) };
    card.relief = card.relief?.filter((r) => next.includes(r.personId));
    if (added.length) log("card_assigned", `assigned ${added.map((id) => findPerson(id).name).join(" and ")}`);
    if (removed.length) log("card_assigned", `unassigned ${removed.map((id) => findPerson(id).name).join(" and ")}`);
    // Assignees watch the card so they hear about changes.
    for (const id of added) if (!card.watcherIds.includes(id)) card.watcherIds.push(id);
  }
  if (input.priority !== undefined && input.priority !== card.priority) {
    card.priority = input.priority;
    log("card_updated", `set the priority to ${input.priority === "high" ? "High" : input.priority === "low" ? "Low" : "Medium"}`);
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

export function moveCard(cardId: string, input: CardMoveInput): CardSummary {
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

export function setCardArchived(cardId: string, archived: boolean): CardSummary {
  const { card, project } = editableCard(cardId);
  if (Boolean(card.archivedAt) === archived) return cardSummary(card);
  card.archivedAt = archived ? nowIso() : null;
  record(project, archived ? "card_archived" : "card_restored", archived ? "archived this card" : "restored this card", card);
  return cardSummary(card);
}

export function watchCard(cardId: string, watching: boolean): CardDetail {
  const card = cardRow(cardId);
  requireSee(projectRow(card.projectId));
  const me = viewer().id;
  card.watcherIds = watching ? [...new Set([...card.watcherIds, me])] : card.watcherIds.filter((id) => id !== me);
  return cardDetail(card);
}

export function liveItems(card: CardRow): ChecklistRow[] {
  return card.checklist.filter((i) => !i.deletedAt);
}

export function checklistItem(card: CardRow, itemId: string): ChecklistRow {
  return liveItems(card).find((i) => i.id === itemId) ?? notFound("That checklist item");
}

export function addChecklistItem(cardId: string, text: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const clean = cleanName(text, "checklist item", 200);
  card.checklist.push({ id: nextId("chk"), text: clean, done: false, doneById: null, doneAt: null, deletedAt: null });
  record(project, "checklist", `added ${clean} to the checklist`, card);
  return cardDetail(card);
}

export function updateChecklistItem(cardId: string, itemId: string, input: { text?: string; done?: boolean }): CardDetail {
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

export function moveChecklistItem(cardId: string, itemId: string, index: number): CardDetail {
  const { card } = editableCard(cardId);
  const item = checklistItem(card, itemId);
  const live = placeAt(liveItems(card), item, index);
  card.checklist = [...live, ...card.checklist.filter((i) => i.deletedAt)];
  card.updatedAt = nowIso();
  return cardDetail(card);
}

export function removeChecklistItem(cardId: string, itemId: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const item = checklistItem(card, itemId);
  item.deletedAt = nowIso();
  record(project, "checklist", `removed ${item.text} from the checklist`, card);
  return cardDetail(card);
}

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** A new project file from an upload, as the server records it. */
function newProjectFile(projectId: string, input: AttachmentInput): ProjectFileRow {
  const name = cleanName(input.name, "file name", 200);
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) invalid("That file is empty. Choose another file.");
  if (input.sizeBytes > MAX_FILE_BYTES) invalid("Files can be up to 25 MB. Compress it or share a link instead.");
  const row: ProjectFileRow = {
    id: nextId("pfl"),
    projectId,
    name,
    sizeBytes: Math.round(input.sizeBytes),
    mimeType: input.mimeType || "application/octet-stream",
    uploadedById: viewer().id,
    uploadedAt: nowIso(),
    ...(input.file ? { fileId: rememberBlob(input.file) } : {}),
    deletedAt: null,
  };
  db().files.push(row);
  return row;
}

function place(card: CardRow, file: ProjectFileRow): void {
  card.attachments.push({
    id: nextId("att"),
    projectFileId: file.id,
    name: file.name,
    sizeBytes: file.sizeBytes,
    mimeType: file.mimeType,
    uploadedById: viewer().id,
    uploadedAt: nowIso(),
    ...(file.fileId ? { fileId: file.fileId } : {}),
  });
}

export function addAttachment(cardId: string, input: AttachmentInput): CardDetail {
  const { card, project } = editableCard(cardId);
  const file = newProjectFile(project.id, input);
  place(card, file);
  record(project, "attachment_added", `attached ${file.name}`, card);
  return cardDetail(card);
}

/** Files from the project's Files tab, put on the card. Files already on it stay as they are. */
export function attachFiles(cardId: string, projectFileIds: string[]): CardDetail {
  const { card, project } = editableCard(cardId);
  const ids = [...new Set(projectFileIds)];
  if (ids.length === 0) invalid("Choose at least one file.");
  if (ids.length > 20) invalid("Attach up to 20 files at a time.");
  const files = ids.map((id) => db().files.find((f) => f.id === id && f.projectId === project.id && !f.deletedAt) ?? notFound("One of those files"));
  const todo = files.filter((f) => !card.attachments.some((a) => a.projectFileId === f.id));
  for (const f of todo) place(card, f);
  if (todo.length > 0) {
    const names = todo.map((f) => f.name);
    record(project, "attachment_added", names.length === 1 ? `attached ${names[0]} from Files` : `attached ${names.length} files from Files: ${names.join(", ")}`, card);
  }
  return cardDetail(card);
}

/** Takes a file off the card; it stays in Files and on other cards. */
export function removeAttachment(cardId: string, attachmentId: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const at = card.attachments.findIndex((a) => a.id === attachmentId);
  if (at < 0) notFound("That file on this card");
  const [gone] = card.attachments.splice(at, 1);
  record(project, "attachment_removed", `removed ${gone?.name ?? "a file"}`, card);
  return cardDetail(card);
}

/** Uploads a file to the project's Files tab, on no card. */
export function addProjectFile(projectId: string, input: AttachmentInput, folderId: string | null = null): ProjectFile {
  const p = projectRow(projectId);
  requireEdit(p);
  if (folderId && !db().folders.some((f) => f.id === folderId && f.projectId === p.id)) notFound("That folder");
  const file = newProjectFile(p.id, input);
  if (folderId) db().placements.set(`${p.id}|file:${file.id}`, folderId);
  record(p, "file_added", `uploaded ${file.name} to Files`);
  return projectFileView(p, file);
}

/** Deletes a project file and takes it off every card. The uploader, Admins and Superadmins. */
export function deleteProjectFile(projectId: string, projectFileId: string): void {
  const p = projectRow(projectId);
  requireEdit(p);
  const file = db().files.find((f) => f.id === projectFileId && f.projectId === p.id && !f.deletedAt) ?? notFound("That file");
  if (!canDeleteFile(file)) throw new ApiError("forbidden", "Only the person who uploaded this file, Admins and Superadmins can delete it.", 403);
  file.deletedAt = nowIso();
  db().placements.delete(`${p.id}|file:${file.id}`);
  record(p, "file_deleted", `deleted ${file.name} from Files`);
  for (const card of db().cards.filter((c) => c.projectId === p.id)) {
    const before = card.attachments.length;
    card.attachments = card.attachments.filter((a) => a.projectFileId !== file.id);
    if (card.attachments.length !== before) record(p, "attachment_removed", `removed ${file.name} (deleted from Files)`, card);
  }
}

export function canDeleteFile(file: ProjectFileRow): boolean {
  return file.uploadedById === viewer().id || hasLevel("admin");
}

export function projectFileView(p: ProjectRow, f: ProjectFileRow): ProjectFile {
  return {
    id: f.id,
    name: f.name,
    sizeBytes: f.sizeBytes,
    mimeType: f.mimeType,
    uploadedBy: personRef(f.uploadedById),
    uploadedAt: f.uploadedAt,
    ...(f.fileId ? { fileId: f.fileId } : {}),
    cards: db()
      .cards.filter((c) => c.projectId === p.id && !c.archivedAt && c.attachments.some((a) => a.projectFileId === f.id))
      .sort((a, b) => cardNumber(a.ref) - cardNumber(b.ref))
      .map((c) => ({ id: c.id, ref: c.ref, title: c.title, boardId: c.boardId })),
    canDelete: p.status !== "archived" && canDeleteFile(f),
  };
}

const cardNumber = (ref: string) => Number(ref.split("-").pop()) || 0;

export function addComment(cardId: string, text: string): CardDetail {
  const { card, project } = editableCard(cardId);
  const clean = text.trim();
  if (!clean) invalid("Write a comment before sending.", { field: "text" });
  if (clean.length > 5000) invalid("Keep comments to 5,000 characters or fewer.", { field: "text" });
  card.comments.push({ id: nextId("cmt"), authorId: viewer().id, text: clean, createdAt: nowIso(), editedAt: null });
  if (!card.watcherIds.includes(viewer().id)) card.watcherIds.push(viewer().id);
  record(project, "comment_added", "commented on this card", card);
  return cardDetail(card);
}

export function editComment(cardId: string, commentId: string, text: string): CardDetail {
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

export function listProjects(query: ProjectListQuery = {}): Project[] {
  const status = query.status ?? "active";
  const search = (query.search ?? "").trim().toLowerCase();
  const rows = db()
    .projects.filter((p) => permissionsFor(p).canSee)
    .filter((p) => status === "all" || p.status === status)
    .filter((p) => !query.entity || query.entity === "all" || p.entityIds.includes(query.entity))
    .filter((p) => !search || `${p.name} ${p.key} ${p.description}`.toLowerCase().includes(search))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (status === "archived" ? rows : mockOrdered("projects", rows)).map(projectView);
}

export function projectActivity(projectId: string): ActivityEvent[] {
  const p = projectRow(projectId);
  requireSee(p);
  return db()
    .events.filter((e) => e.projectId === p.id)
    .reverse()
    .sort(newest)
    .slice(0, 100)
    .map(eventView);
}

export function projectFiles(projectId: string): ProjectFile[] {
  const p = projectRow(projectId);
  requireSee(p);
  return db()
    .files.filter((f) => f.projectId === p.id && !f.deletedAt)
    .map((f) => projectFileView(p, f))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

/** What chat's card chips show for the references the viewer may open (see GET /v1/cards/lookup). */
export function mockCardLinks(refs: string[]): ChatCardLink[] {
  const wanted = new Set(refs.map((r) => r.toUpperCase()));
  return db().cards.flatMap((card) => {
    const p = db().projects.find((x) => x.id === card.projectId);
    const lane = db().lanes.find((l) => l.id === card.laneId);
    if (!wanted.has(card.ref.toUpperCase()) || card.archivedAt || !p || !lane || !permissionsFor(p).canSee) return [];
    return [{ reference: card.ref, title: card.title, projectId: p.id, projectName: p.name, listName: lane.name, done: isFinishedLane(lane) }];
  });
}
