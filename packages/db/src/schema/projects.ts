import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { id } from "./columns";

// Tables for the projects module (docs/08-database/README.md). Owned by apps/api/src/modules/projects.
// Positions are fractional (REAL): a move writes one row, not the whole lane.

export const projects = sqliteTable(
  "projects",
  {
    id: id(),
    name: text("name").notNull(),
    /** Prefix of card references: "SCR" in "SCR-42". */
    key: text("key").notNull(),
    description: text("description").notNull().default(""),
    entityScope: text("entity_scope", { enum: ["solutions", "lab", "both"] }).notNull(),
    status: text("status", { enum: ["active", "archived"] }).notNull().default("active"),
    /** Per-project counter: the number the next card gets. */
    nextCardNumber: integer("next_card_number").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    createdBy: text("created_by"),
    archivedAt: integer("archived_at"),
    archivedBy: text("archived_by"),
  },
  (t) => [uniqueIndex("projects_key_idx").on(t.key), index("projects_status_idx").on(t.status)],
);

export const projectMembers = sqliteTable(
  "project_members",
  {
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    projectRole: text("project_role", { enum: ["lead", "overseer", "member"] }).notNull(),
    addedBy: text("added_by"),
    addedAt: integer("added_at").notNull(),
    /** Removing a member sets this; adding them again clears it. */
    removedAt: integer("removed_at"),
    removedBy: text("removed_by"),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_members_user_idx").on(t.userId),
    // Exactly one Overseer per project.
    uniqueIndex("project_members_overseer_idx").on(t.projectId).where(sql`project_role = 'overseer' and removed_at is null`),
  ],
);

export const boards = sqliteTable(
  "boards",
  {
    id: id(),
    projectId: text("project_id").notNull(),
    name: text("name").notNull(),
    position: real("position").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    archivedAt: integer("archived_at"),
  },
  (t) => [index("boards_project_idx").on(t.projectId)],
);

/** A board's lanes (the client calls them lanes; the API calls them lists). */
export const lists = sqliteTable(
  "lists",
  {
    id: id(),
    boardId: text("board_id").notNull(),
    name: text("name").notNull(),
    position: real("position").notNull(),
    /** Work-in-progress limit, or null for none. */
    wipLimit: integer("wip_limit"),
    /** Cards here count as finished. */
    isDone: integer("is_done", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
    archivedAt: integer("archived_at"),
  },
  (t) => [index("lists_board_idx").on(t.boardId, t.position)],
);

export const cards = sqliteTable(
  "cards",
  {
    id: id(),
    projectId: text("project_id").notNull(),
    boardId: text("board_id").notNull(),
    listId: text("list_id").notNull(),
    /** Human reference such as "SCR-46" (key + number). Unique. */
    reference: text("reference").notNull(),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    position: real("position").notNull(),
    /** Dhaka calendar days, "YYYY-MM-DD". */
    startOn: text("start_on"),
    dueOn: text("due_on"),
    /** Set when the card enters a Done list, cleared when it leaves. */
    completedAt: integer("completed_at"),
    completedBy: text("completed_by"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    archivedAt: integer("archived_at"),
    archivedBy: text("archived_by"),
    /** The chat message this card was made from (ids only; the message lives in a Durable Object). */
    sourceConversationId: text("source_conversation_id"),
    sourceMessageId: text("source_message_id"),
    /** How urgent the card is. The board tints the top of the card by it. Last column: card-create.ts selects in this order. */
    priority: text("priority", { enum: ["low", "medium", "high"] }).notNull().default("low"),
  },
  (t) => [
    uniqueIndex("cards_reference_idx").on(t.reference),
    index("cards_list_idx").on(t.listId, t.position),
    index("cards_board_idx").on(t.boardId),
    index("cards_project_idx").on(t.projectId),
    index("cards_completed_idx").on(t.completedBy, t.completedAt),
  ],
);

export const cardAssignees = sqliteTable(
  "card_assignees",
  {
    cardId: text("card_id").notNull(),
    userId: text("user_id").notNull(),
    /** Who assigned them, and so answers a request for relief. Null when not known (migration 0049). */
    assignedBy: text("assigned_by"),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.userId] }), index("card_assignees_user_idx").on(t.userId)],
);

/** An assignee asking to be taken off a card, with their reason. */
export const cardReliefRequests = sqliteTable(
  "card_relief_requests",
  {
    id: id(),
    cardId: text("card_id").notNull(),
    userId: text("user_id").notNull(),
    reason: text("reason").notNull(),
    status: text("status", { enum: ["open", "relieved", "declined", "withdrawn"] }).notNull().default("open"),
    askedAt: integer("asked_at").notNull(),
    answeredAt: integer("answered_at"),
    answeredBy: text("answered_by"),
    /** Who got the card instead, if anyone. */
    givenTo: text("given_to"),
  },
  (t) => [uniqueIndex("card_relief_open_idx").on(t.cardId, t.userId).where(sql`${t.status} = 'open'`)],
);

export const labels = sqliteTable(
  "labels",
  {
    id: id(),
    boardId: text("board_id").notNull(),
    name: text("name").notNull(),
    colorHex: text("color_hex").notNull(),
  },
  (t) => [index("labels_board_idx").on(t.boardId)],
);

export const cardLabels = sqliteTable(
  "card_labels",
  { cardId: text("card_id").notNull(), labelId: text("label_id").notNull() },
  (t) => [primaryKey({ columns: [t.cardId, t.labelId] })],
);

/** One flat checklist per card (the client shows a single list), so items hang off the card. */
export const checklistItems = sqliteTable(
  "checklist_items",
  {
    id: id(),
    cardId: text("card_id").notNull(),
    text: text("text").notNull(),
    doneAt: integer("done_at"),
    doneBy: text("done_by"),
    position: real("position").notNull(),
    createdAt: integer("created_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [index("checklist_items_card_idx").on(t.cardId, t.position)],
);

/**
 * A project's files, for its Files tab: uploaded there or on a card. One file can sit on many cards
 * (card_attachments). Deleting one is soft and takes it off every card.
 */
export const projectFiles = sqliteTable(
  "project_files",
  {
    id: id(),
    projectId: text("project_id").notNull(),
    /** The R2 file row, when the bytes were uploaded through /v1/files. */
    fileId: text("file_id"),
    name: text("name").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    mimeType: text("mime_type").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    uploadedAt: integer("uploaded_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [index("project_files_project_idx").on(t.projectId, t.uploadedAt), index("project_files_file_idx").on(t.fileId)],
);

/**
 * Folders of a project's Files tab, shared by everyone in the project. `parent_id` null is the top level. Deleting
 * one is a hard delete (with the folders inside it); the files in it are soft-deleted at the same time.
 */
export const projectFolders = sqliteTable(
  "project_folders",
  {
    id: id(),
    projectId: text("project_id").notNull(),
    parentId: text("parent_id"),
    name: text("name").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [index("project_folders_project_idx").on(t.projectId, t.parentId)],
);

/**
 * Which folder a project file ("file", a project_files id) or a project document ("document", a library_items id)
 * sits in. No row: the top level. A document sits in a folder here only; the Documents page does not change.
 */
export const projectFolderItems = sqliteTable(
  "project_folder_items",
  {
    projectId: text("project_id").notNull(),
    itemKind: text("item_kind", { enum: ["file", "document"] }).notNull(),
    itemId: text("item_id").notNull(),
    folderId: text("folder_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.itemKind, t.itemId] }), index("project_folder_items_folder_idx").on(t.folderId)],
);

/**
 * A project file on a card: who put it there and when. Removing it from the card is soft (deleted_at); putting it
 * back revives the same row. The name, size and type repeat the project file's for the card view.
 */
export const cardAttachments = sqliteTable(
  "card_attachments",
  {
    id: id(),
    cardId: text("card_id").notNull(),
    /** The project file this is. Set on every row (migration 0022 filled in the older ones). */
    projectFileId: text("project_file_id"),
    /** The R2 file row, when the bytes were uploaded through /v1/files. */
    fileId: text("file_id"),
    name: text("name").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    mimeType: text("mime_type").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    uploadedAt: integer("uploaded_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (t) => [
    index("card_attachments_card_idx").on(t.cardId),
    index("card_attachments_file_idx").on(t.fileId),
    uniqueIndex("card_attachments_card_project_file_idx").on(t.cardId, t.projectFileId),
    index("card_attachments_project_file_idx").on(t.projectFileId),
  ],
);

export const cardComments = sqliteTable(
  "card_comments",
  {
    id: id(),
    cardId: text("card_id").notNull(),
    authorId: text("author_id").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
    editedAt: integer("edited_at"),
    deletedAt: integer("deleted_at"),
  },
  (t) => [index("card_comments_card_idx").on(t.cardId, t.createdAt)],
);

export const cardWatchers = sqliteTable(
  "card_watchers",
  { cardId: text("card_id").notNull(), userId: text("user_id").notNull() },
  (t) => [primaryKey({ columns: [t.cardId, t.userId] })],
);

/** Card history and the project activity feed (card_id is null for project-level events). Append-only. */
export const cardHistory = sqliteTable(
  "card_history",
  {
    id: id(),
    projectId: text("project_id").notNull(),
    cardId: text("card_id"),
    actorId: text("actor_id").notNull(),
    /** An ActivityKind from packages/types. */
    kind: text("kind").notNull(),
    /** Sentence after the actor's name: "moved this card from To do to In progress". */
    summary: text("summary").notNull(),
    at: integer("at").notNull(),
  },
  (t) => [index("card_history_project_idx").on(t.projectId, t.at), index("card_history_card_idx").on(t.cardId, t.at)],
);
