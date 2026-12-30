import type { EntityId, PersonRef } from "./core";
import type { HubItem } from "./documents";
import type { ProjectOrigin } from "./projects-hub";

/** A person's role inside one project. Leads and the Overseer manage the project; there is exactly one Overseer. */
export type ProjectRole = "lead" | "member" | "overseer";

export type ProjectStatus = "active" | "archived";

export interface ProjectMember {
  person: PersonRef;
  projectRole: ProjectRole;
  addedAt: string;
}

/** What the signed-in person may do in a project. Computed by the API; the UI hides what is false. */
export interface ProjectPermissions {
  /** Add, edit and move cards and lanes. Members of the project, Admins and Superadmins; never in an archived project. */
  canEdit: boolean;
  /** Edit settings, members and project roles, archive. Leads, the Overseer, Admins and Superadmins. */
  canManage: boolean;
}

export interface BoardSummary {
  id: string;
  projectId: string;
  name: string;
  /** Open (not archived) cards on the board. */
  cardCount: number;
}

export interface Project {
  id: string;
  name: string;
  /** Prefix of the card references: "SCR" in "SCR-42". */
  key: string;
  description: string;
  /** Company, Lab or both. */
  entityIds: EntityId[];
  status: ProjectStatus;
  members: ProjectMember[];
  boards: BoardSummary[];
  /** The project's chat channel, created with the project. */
  chat: { channelId: string; recentMessageCount: number; lastMessageAt: string | null };
  /** The project's Voice channel (to join its call), or null when it has none or it is turned off. */
  voiceChannelId: string | null;
  /** The approved funding call that opened the project's fund. Superadmins only; null for everyone else. */
  origin: ProjectOrigin | null;
  openCardCount: number;
  overdueCardCount: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  /** The signed-in person's role here, or null when they see it as an Admin or Superadmin. */
  myRole: ProjectRole | null;
  permissions: ProjectPermissions;
}

export interface ProjectListQuery {
  /** "all" or one entity. Members see only their projects whatever the filter. */
  entity?: EntityId | "all";
  /** Default "active". */
  status?: ProjectStatus | "all";
  search?: string;
}

export interface ProjectCreateInput {
  name: string;
  description?: string;
  entityIds: EntityId[];
  leadId: string;
  /** Other members. The lead is added as Lead; the creator becomes Overseer unless listed as the lead. */
  memberIds: string[];
}

export interface ProjectUpdateInput {
  name?: string;
  description?: string;
  entityIds?: EntityId[];
}

export interface Lane {
  id: string;
  boardId: string;
  name: string;
  /** Work-in-progress limit, or null for none. */
  wipLimit: number | null;
  /** Cards here count as finished (the Done lane). */
  done: boolean;
}

export interface CardLabel {
  id: string;
  name: string;
  /** Hex colour chosen for the board. The UI also shows the name, never colour alone. */
  color: string;
}

export type CardPriority = "low" | "medium" | "high";

export interface CardSummary {
  id: string;
  /** Human reference: "SCR-42". */
  ref: string;
  projectId: string;
  boardId: string;
  laneId: string;
  title: string;
  labels: CardLabel[];
  priority: CardPriority;
  assignees: PersonRef[];
  /** Calendar dates in Dhaka, "YYYY-MM-DD". */
  startOn: string | null;
  dueOn: string | null;
  /** In a Done lane. */
  done: boolean;
  checklist: { done: number; total: number };
  commentCount: number;
  attachmentCount: number;
  /** The signed-in person watches the card. */
  watching: boolean;
  archivedAt: string | null;
  updatedAt: string;
}

export interface Board {
  id: string;
  name: string;
  project: Pick<Project, "id" | "name" | "key" | "entityIds" | "status" | "members" | "permissions">;
  /** In order. */
  lanes: Lane[];
  /** Open cards, ordered by lane and position. */
  cards: CardSummary[];
  /** Open cards in each lane (by lane id). Larger than the cards sent when the board was asked for only the first of each lane. */
  laneTotals: Record<string, number>;
  /** Labels defined for this board. */
  labels: CardLabel[];
}

/** One page of a lane's cards, for "Load more". */
export interface LaneCardsPage {
  items: CardSummary[];
  /** Open cards in the lane now. */
  total: number;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  doneBy: PersonRef | null;
  doneAt: string | null;
}

/** A project file on one card. The same project file can sit on many cards; each placing is its own attachment. */
export interface CardAttachment {
  /** This placing on this card (remove it with `removeAttachment`). */
  id: string;
  /** The project file, as listed in the project's Files tab. */
  projectFileId: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  /** Who put the file on this card, and when. */
  uploadedBy: PersonRef;
  uploadedAt: string;
  /** The stored file, when its bytes were uploaded. Ask `files.url` for a download link. */
  fileId?: string;
}

export interface CardCommentMention {
  id: string;
  /** What follows the @ in the text: "Nadia". */
  handle: string;
  name: string;
}

export interface CardComment {
  id: string;
  author: PersonRef;
  /** Plain text with line breaks; mentions are written as "@Handle". */
  text: string;
  mentions: CardCommentMention[];
  createdAt: string;
  editedAt: string | null;
}

export type ActivityKind =
  | "project_created"
  | "project_updated"
  | "project_archived"
  | "project_restored"
  | "member_added"
  | "member_removed"
  | "member_role_changed"
  | "lane_added"
  | "lane_updated"
  | "card_created"
  | "card_moved"
  | "card_updated"
  | "card_assigned"
  | "card_dates"
  | "card_labels"
  | "checklist"
  | "attachment_added"
  | "attachment_removed"
  | "file_added"
  | "file_deleted"
  | "comment_added"
  | "card_archived"
  | "card_restored";

/** One change: who, what, when. Card history and the project activity feed use the same shape. */
export interface ActivityEvent {
  id: string;
  projectId: string;
  kind: ActivityKind;
  actor: PersonRef;
  /** Sentence after the actor's name: "moved this card from To do to In progress". */
  summary: string;
  at: string;
  card: { id: string; ref: string; title: string; boardId: string } | null;
}

export interface CardDetail extends CardSummary {
  description: string;
  checklistItems: ChecklistItem[];
  attachments: CardAttachment[];
  comments: CardComment[];
  watchers: PersonRef[];
  /** Newest first. */
  history: ActivityEvent[];
  createdBy: PersonRef;
  createdAt: string;
  permissions: ProjectPermissions;
  /** The chat message the card was made from, or null. */
  source: CardSource | null;
  relief: CardRelief;
}

/** An assignee asking to be taken off the card. */
export interface ReliefRequest {
  id: string;
  person: PersonRef;
  reason: string;
  askedAt: string;
  /** The viewer may answer: they assigned the person, or manage the project. */
  canAnswer: boolean;
}

export interface CardRelief {
  /** The Point of No Return (PoNR), 24 hours before the card is due: from this UTC time nobody can ask. Null without a due date. */
  noReturnAt: string | null;
  /** The viewer was assigned by someone else and the card is not finished: they ask for relief instead of taking themselves off. */
  applies: boolean;
  /** Open requests the viewer may read: their own, and those they may answer. */
  requests: ReliefRequest[];
}

/** Where a card came from: a chat message. `conversationName` is null when the viewer can no longer read that conversation (show no link). */
export interface CardSource {
  conversationId: string;
  conversationName: string | null;
  messageId: string;
}

export interface CardCreateInput {
  laneId: string;
  title: string;
  description?: string;
  /** Set when the card is made from a chat message in a channel of the same project. */
  source?: { conversationId: string; messageId: string };
}

export interface CardUpdateInput {
  title?: string;
  description?: string;
  startOn?: string | null;
  dueOn?: string | null;
  priority?: CardPriority;
  labelIds?: string[];
  assigneeIds?: string[];
}

export interface CardMoveInput {
  laneId: string;
  /** Position in the target lane, from 0, counted without the card itself. */
  index: number;
}

export interface AttachmentInput {
  name: string;
  sizeBytes: number;
  mimeType: string;
  /** The file itself. Uploaded by the client, never sent in JSON. */
  file?: Blob;
}

/** A card a project file sits on. */
export interface ProjectFileCard {
  id: string;
  ref: string;
  title: string;
  boardId: string;
}

/**
 * A file of the project, for its Files tab: uploaded there or on a card. It can sit on any number of cards (or
 * none), and a card can pick it from here.
 */
export interface ProjectFile {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  uploadedBy: PersonRef;
  uploadedAt: string;
  /** The stored file, when its bytes were uploaded. Ask `files.url` for a download link. */
  fileId?: string;
  /** The open cards it sits on, by reference. Archived cards are left out. */
  cards: ProjectFileCard[];
  /** The uploader, Admins and Superadmins may delete it, while the project is not archived. */
  canDelete: boolean;
}

// ---------- Files tab folders (shared by the whole project) ----------

/**
 * What the Files tab's folders hold: a project file, or a project document (an organisation file from the
 * Documents page linked to this project; read-only here, never deleted from the project).
 */
export type ProjectEntryKind = "file" | "document";

export interface ProjectEntryRef {
  kind: ProjectEntryKind;
  id: string;
}

/** A folder of the project's Files tab. Counts are what sits directly in it. */
export interface ProjectFolder {
  id: string;
  parentId: string | null;
  name: string;
  /** Files and documents directly in it. */
  itemCount: number;
  /** Folders directly in it. */
  folderCount: number;
  fileCount: number;
  documentCount: number;
}

export type ProjectExplorerEntry = { kind: "file"; id: string; file: ProjectFile } | { kind: "document"; id: string; document: HubItem };

/** One folder level of the Files tab, with the project's whole folder tree. */
export interface ProjectExplorerView {
  folders: ProjectFolder[];
  /** The folder shown; null is the top level. */
  folderId: string | null;
  /** Files and documents in it, by name (at most 300). */
  entries: ProjectExplorerEntry[];
  /** How many there are in all, when more than `entries`. */
  total: number;
}

export interface CreateProjectFolderInput {
  name: string;
  parentId?: string | null;
}

export interface ProjectFolderPatch {
  name?: string;
  parentId?: string | null;
}

export interface ProjectPlaceInput {
  items: ProjectEntryRef[];
  /** null: back to the top level. */
  folderId: string | null;
}

/** What deleting a folder removed: folders, the project files deleted with them, and the documents moved to the top level. */
export interface ProjectFolderDeleted {
  folders: number;
  files: number;
  documents: number;
}
