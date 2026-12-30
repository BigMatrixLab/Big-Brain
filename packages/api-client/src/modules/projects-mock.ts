import { mockList, mockRead, mockWrite, notFound } from "../mock/transport";
import { saveMockOrder } from "../mock/personal-order";
import { mockCardChat } from "./projects-chat";
import { mockProjectNotes } from "./project-notes";
import { mockProjectHub } from "./projects-hub";
import type { ProjectsApi } from "./projects";
import { boardRow, cardDetail, cardRow, projectRow, projectView, requireSee } from "./projects-mock-views";
import { addLane, addMember, archivedCards, boardView, laneCardsPage, createCard, createProject, moveLane, removeMember, setMemberRole, setStatus, updateLane, updateProject } from "./projects-mock-writes";
import {
  addAttachment,
  addChecklistItem,
  addComment,
  addProjectFile,
  attachFiles,
  deleteProjectFile,
  editComment,
  listProjects,
  moveCard,
  moveChecklistItem,
  projectActivity,
  projectFiles,
  removeAttachment,
  removeChecklistItem,
  setCardArchived,
  updateCard,
  updateChecklistItem,
  watchCard,
} from "./projects-mock-cards";
import { answerRelief, askRelief, withdrawRelief } from "./projects-mock-relief";
import { mockProjectDocuments } from "./documents-hub-mock";
import { createProjectFolder, deleteProjectFolder, placeInProjectFolder, projectExplorer, updateProjectFolder } from "./projects-mock-folders";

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
    notes: mockProjectNotes(),
    list: (query) => mockList(() => listProjects(query), () => []),
    setOrder: (ids) => mockWrite(() => saveMockOrder("projects", listProjects(), ids)),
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
    board: (boardId, perLane) =>
      mockList(
        () => boardView(boardRow(boardId), perLane),
        () => ({ ...boardView(boardRow(boardId), perLane), cards: [], laneTotals: {} }),
      ),
    laneCards: (laneId, offset, limit) => mockRead(() => laneCardsPage(laneId, offset, limit)),
    archivedCards: (boardId) => mockRead(() => archivedCards(boardId)),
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
    askRelief: (cardId, reason) => mockWrite(() => askRelief(cardId, reason)),
    withdrawRelief: (cardId) => mockWrite(() => withdrawRelief(cardId)),
    answerRelief: (cardId, requestId, answer) => mockWrite(() => answerRelief(cardId, requestId, answer)),
    watchCard: (cardId, watching) => mockWrite(() => watchCard(cardId, watching)),

    addChecklistItem: (cardId, text) => mockWrite(() => addChecklistItem(cardId, text)),
    updateChecklistItem: (cardId, itemId, input) => mockWrite(() => updateChecklistItem(cardId, itemId, input)),
    moveChecklistItem: (cardId, itemId, index) => mockWrite(() => moveChecklistItem(cardId, itemId, index)),
    removeChecklistItem: (cardId, itemId) => mockWrite(() => removeChecklistItem(cardId, itemId)),

    addAttachment: (cardId, input) => mockWrite(() => addAttachment(cardId, input)),
    attachFiles: (cardId, projectFileIds) => mockWrite(() => attachFiles(cardId, projectFileIds)),
    removeAttachment: (cardId, attachmentId) => mockWrite(() => removeAttachment(cardId, attachmentId)),
    addComment: (cardId, text) => mockWrite(() => addComment(cardId, text)),
    editComment: (cardId, commentId, text) => mockWrite(() => editComment(cardId, commentId, text)),

    activity: (projectId) => mockList(() => projectActivity(projectId), () => []),
    files: (projectId) => mockList(() => projectFiles(projectId), () => []),
    addFile: (projectId, input, folderId) => mockWrite(() => addProjectFile(projectId, input, folderId ?? null)),
    deleteFile: (projectId, projectFileId) => mockWrite(() => deleteProjectFile(projectId, projectFileId)),
    documents: (projectId) =>
      mockList(
        () => {
          requireSee(projectRow(projectId));
          return [...mockProjectDocuments(projectId)].sort((a, b) => b.date.localeCompare(a.date));
        },
        () => [],
      ),
    // "Empty lists" shows the folders with nothing in them.
    explorer: (projectId, folderId) =>
      mockList(
        () => projectExplorer(projectId, folderId ?? null),
        () => ({ ...projectExplorer(projectId, folderId ?? null), entries: [], total: 0 }),
      ),
    createFolder: (projectId, input) => mockWrite(() => createProjectFolder(projectId, input)),
    updateFolder: (projectId, folderId, patch) => mockWrite(() => updateProjectFolder(projectId, folderId, patch)),
    deleteFolder: (projectId, folderId, options) => mockWrite(() => deleteProjectFolder(projectId, folderId, options?.deleteFiles ?? false)),
    placeInFolder: (projectId, input) => mockWrite(() => placeInProjectFolder(projectId, input)),
  };
}
