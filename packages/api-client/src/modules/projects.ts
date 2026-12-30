import type {
  LaneCardsPage,
  ActivityEvent,
  AttachmentInput,
  Board,
  CardCreateInput,
  CardDetail,
  CardMoveInput,
  CardSummary,
  CardUpdateInput,
  CreateProjectFolderInput,
  HubItem,
  Lane,
  Project,
  ProjectCreateInput,
  ProjectExplorerView,
  ProjectFile,
  ProjectFolder,
  ProjectFolderDeleted,
  ProjectFolderPatch,
  ProjectListQuery,
  ProjectPlaceInput,
  ProjectRole,
  ProjectUpdateInput,
} from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { uploadFile } from "../files";
import { httpCardChat, type CardChatApi } from "./projects-chat";
import { httpProjectHub, type ProjectHubApi } from "./projects-hub";
import { httpProjectNotes, type ProjectNotesApi } from "./project-notes";
import { addLane, addMember, createCard, moveLane, record, removeMember, setMemberRole, updateLane } from "./projects-mock-writes";
import { addAttachment, addChecklistItem, addComment, editComment, moveCard, moveChecklistItem, removeChecklistItem, updateCard, updateChecklistItem, watchCard } from "./projects-mock-cards";

export { projectKey, mentionHandle, placeAt } from "./projects-mock-data";
export { resetMockProjects } from "./projects-mock-reset";
export { mockProjectsSnapshot, mockCardsSnapshot } from "./projects-mock-views";
export type { MockProjectSnapshot, MockCardSnapshot } from "./projects-mock-views";
export { mockMakeCardFor, mockCardRef, mockCardLinks, mockCanMakeCards } from "./projects-mock-cards";
export type { MockMeetingCardInput } from "./projects-mock-cards";
export { mockProjectsApi } from "./projects-mock";

export interface ProjectsApi extends ProjectHubApi, CardChatApi {
  /** Projects the signed-in person may see: their own for Members, all for Admins and Superadmins. */
  list(query?: ProjectListQuery): Promise<Project[]>;
  /** Saves the signed-in person's own order of their active projects. Part of the list is enough. */
  setOrder(ids: string[]): Promise<void>;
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

  /**
   * A board with its lanes, open cards and labels. With `perLane`, only the first N cards of each lane
   * come back; `laneTotals` says how many each holds and `laneCards` fetches the rest.
   */
  board(boardId: string, perLane?: number): Promise<Board>;
  /** The lane's open cards from `offset`, at most `limit`: the pages behind "Load more". */
  laneCards(laneId: string, offset: number, limit: number): Promise<LaneCardsPage>;
  /** The board's archived cards, newest archived first. */
  archivedCards(boardId: string): Promise<CardSummary[]>;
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
  /** Asks to be taken off a card someone else assigned you, until its Point of No Return. */
  askRelief(cardId: string, reason: string): Promise<CardDetail>;
  withdrawRelief(cardId: string): Promise<CardDetail>;
  /** Takes the person off the card and gives it to `assignTo` (null: nobody for now), or declines. */
  answerRelief(cardId: string, requestId: string, answer: { relieve: boolean; assignTo?: string | null }): Promise<CardDetail>;

  addChecklistItem(cardId: string, text: string): Promise<CardDetail>;
  updateChecklistItem(cardId: string, itemId: string, input: { text?: string; done?: boolean }): Promise<CardDetail>;
  moveChecklistItem(cardId: string, itemId: string, index: number): Promise<CardDetail>;
  removeChecklistItem(cardId: string, itemId: string): Promise<CardDetail>;

  /**
   * Uploads a new file on the card (the bytes go to R2 through a signed URL). It becomes a project file too, in
   * the Files tab, where other cards can pick it.
   */
  addAttachment(cardId: string, input: AttachmentInput): Promise<CardDetail>;
  /** Puts files from the project's Files tab on the card (up to 20 at a time). Files already on it stay. */
  attachFiles(cardId: string, projectFileIds: string[]): Promise<CardDetail>;
  /** Takes a file off the card. It stays in the Files tab and on other cards. */
  removeAttachment(cardId: string, attachmentId: string): Promise<CardDetail>;
  addComment(cardId: string, text: string): Promise<CardDetail>;
  /** Only the author may edit a comment. */
  editComment(cardId: string, commentId: string, text: string): Promise<CardDetail>;

  /** Everything that happened in the project, newest first. */
  activity(projectId: string): Promise<ActivityEvent[]>;
  /** Every file of the project (uploaded in Files or on a card), newest first, with the open cards each sits on. */
  files(projectId: string): Promise<ProjectFile[]>;
  /** Uploads a file to the project's Files tab, on no card yet, into a folder (or the top level). Needs `input.file`. */
  addFile(projectId: string, input: AttachmentInput, folderId?: string | null): Promise<ProjectFile>;
  /** Deletes a project file (the uploader, Admins and Superadmins). It comes off every card it sat on. */
  deleteFile(projectId: string, projectFileId: string): Promise<void>;

  /** The project's documents from the Documents page (organisation files linked to it), newest first. Confidential ones for Superadmins only. */
  documents(projectId: string): Promise<HubItem[]>;
  /** One folder level of the Files tab (null: the top level): its files and the project's documents, with the folder tree. */
  explorer(projectId: string, folderId?: string | null): Promise<ProjectExplorerView>;
  createFolder(projectId: string, input: CreateProjectFolderInput): Promise<ProjectFolder>;
  /** Renames a folder, or moves it with `parentId` (null: the top level). */
  updateFolder(projectId: string, folderId: string, patch: ProjectFolderPatch): Promise<ProjectFolder>;
  /**
   * Deletes a folder and the folders inside it. Its project files are deleted too, only with `deleteFiles` (without
   * it a folder holding files is refused). Documents from the Documents page are never deleted: they go to the top level.
   */
  deleteFolder(projectId: string, folderId: string, options?: { deleteFiles?: boolean }): Promise<ProjectFolderDeleted>;
  /** Files project files and documents into a folder, or back to the top level with `folderId: null`. */
  placeInFolder(projectId: string, input: ProjectPlaceInput): Promise<{ moved: number }>;

  /** The project's Notes tab. */
  notes: ProjectNotesApi;
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

export function httpProjectsApi(http: Http): ProjectsApi {
  const items = <T>(p: Promise<{ items: T[] }>) => p.then((r) => r.items);
  return {
    ...httpProjectHub(http),
    ...httpCardChat(http),
    notes: httpProjectNotes(http),
    list: (query = {}) => items(http.get(`/v1/projects${qs({ entity: query.entity, status: query.status, q: query.search })}`)),
    setOrder: (ids) => http.put("/v1/projects/order", { ids }),
    get: (id) => http.get(`/v1/projects/${enc(id)}`),
    create: (input) => http.post("/v1/projects", input),
    update: (id, input) => http.patch(`/v1/projects/${enc(id)}`, input),
    archive: (id) => http.post(`/v1/projects/${enc(id)}/archive`),
    restore: (id) => http.post(`/v1/projects/${enc(id)}/restore`),
    addMember: (id, personId, role = "member") => http.post(`/v1/projects/${enc(id)}/members`, { personId, role }),
    setMemberRole: (id, personId, role) => http.patch(`/v1/projects/${enc(id)}/members/${enc(personId)}`, { role }),
    removeMember: (id, personId) => http.delete(`/v1/projects/${enc(id)}/members/${enc(personId)}`),

    board: (boardId, perLane) => http.get(`/v1/boards/${enc(boardId)}${qs({ perLane })}`),
    laneCards: (laneId, offset, limit) => http.get(`/v1/lists/${enc(laneId)}/cards${qs({ offset, limit })}`),
    archivedCards: (boardId) => items(http.get(`/v1/boards/${enc(boardId)}/archived-cards`)),
    addLane: (boardId, name) => http.post(`/v1/boards/${enc(boardId)}/lists`, { name }),
    updateLane: (laneId, input) => http.patch(`/v1/lists/${enc(laneId)}`, input),
    moveLane: (laneId, index) => items(http.post(`/v1/lists/${enc(laneId)}/move`, { index })),

    card: (idOrRef) => http.get(`/v1/cards/${enc(idOrRef)}`),
    // The server takes the description and the chat source too (cardCreateBody); they used to be dropped here.
    createCard: (boardId, input) =>
      http.post(`/v1/lists/${enc(input.laneId)}/cards`, {
        boardId,
        title: input.title,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.source ? { source: input.source } : {}),
      }),
    updateCard: (cardId, input) => http.patch(`/v1/cards/${enc(cardId)}`, input),
    askRelief: (cardId, reason) => http.post(`/v1/cards/${enc(cardId)}/relief`, { reason }),
    withdrawRelief: (cardId) => http.delete(`/v1/cards/${enc(cardId)}/relief`),
    answerRelief: (cardId, requestId, answer) => http.post(`/v1/cards/${enc(cardId)}/relief/${enc(requestId)}/answer`, answer),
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
    attachFiles: (cardId, projectFileIds) => http.post(`/v1/cards/${enc(cardId)}/attachments/from-files`, { projectFileIds }),
    removeAttachment: (cardId, attachmentId) => http.delete(`/v1/cards/${enc(cardId)}/attachments/${enc(attachmentId)}`),
    addComment: (cardId, text) => http.post(`/v1/cards/${enc(cardId)}/comments`, { text }),
    editComment: (cardId, commentId, text) => http.patch(`/v1/cards/${enc(cardId)}/comments/${enc(commentId)}`, { text }),

    activity: (projectId) => items(http.get(`/v1/projects/${enc(projectId)}/activity`)),
    files: (projectId) => items(http.get(`/v1/projects/${enc(projectId)}/files`)),
    addFile: async (projectId, input, folderId) => {
      if (!input.file) throw new Error("Choose a file to upload.");
      const fileId = await uploadFile(http, input.file, { name: input.name, ownerModule: "card" });
      return http.post(`/v1/projects/${enc(projectId)}/files`, folderId ? { fileId, folderId } : { fileId });
    },
    deleteFile: async (projectId, projectFileId) => {
      await http.delete(`/v1/projects/${enc(projectId)}/files/${enc(projectFileId)}`);
    },
    documents: (projectId) => items(http.get(`/v1/projects/${enc(projectId)}/documents`)),
    explorer: (projectId, folderId) => http.get(`/v1/projects/${enc(projectId)}/explorer${qs({ folder: folderId ?? undefined })}`),
    createFolder: (projectId, input) => http.post(`/v1/projects/${enc(projectId)}/folders`, input),
    updateFolder: (projectId, folderId, patch) => http.patch(`/v1/projects/${enc(projectId)}/folders/${enc(folderId)}`, patch),
    deleteFolder: (projectId, folderId, options = {}) => http.delete(`/v1/projects/${enc(projectId)}/folders/${enc(folderId)}${options.deleteFiles ? "?files=delete" : ""}`),
    placeInFolder: (projectId, input) => http.post(`/v1/projects/${enc(projectId)}/explorer/place`, input),
  };
}
