import { z } from "zod";

// Not imported from ./index: index re-exports this file, and a cycle would leave these undefined at load.
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date like 20 Nov 2026.");
const entityId = z.enum(["solutions", "lab"]);
const idString = z.string().min(1).max(100);

// Validation schemas for the projects module. Messages say how to fix the problem.

const text = (what: string, max: number) =>
  z
    .string({ error: `Type a ${what}.` })
    .trim()
    .min(1, `Type a ${what}.`)
    .max(max, `Keep the ${what} to ${max} characters or fewer.`);

export const projectRole = z.enum(["lead", "overseer", "member"]);

export const projectListQuery = z.object({
  entity: z.enum(["all", "solutions", "lab"]).optional(),
  status: z.enum(["active", "archived", "all"]).optional(),
  q: z.string().max(100).optional(),
});

const entityList = z.array(entityId).min(1, "Choose Company, Lab or both.").max(2);

export const projectCreateBody = z.object({
  name: text("project name", 80),
  description: z.string().trim().max(2000, "Keep the description to 2,000 characters or fewer.").optional(),
  entityIds: entityList,
  leadId: idString,
  memberIds: z.array(idString).max(100).default([]),
});

export const projectUpdateBody = z.object({
  name: text("project name", 80).optional(),
  description: z.string().trim().max(2000, "Keep the description to 2,000 characters or fewer.").optional(),
  entityIds: entityList.optional(),
});

export const memberAddBody = z.object({ personId: idString, role: projectRole.default("member") });
export const memberRoleBody = z.object({ role: projectRole });

export const listCreateBody = z.object({ name: text("lane name", 40) });
export const listUpdateBody = z.object({
  name: text("lane name", 40).optional(),
  wipLimit: z.number().int("Set a limit from 1 to 99, or none.").min(1, "Set a limit from 1 to 99, or none.").max(99, "Set a limit from 1 to 99, or none.").nullable().optional(),
});
export const listMoveBody = z.object({ index: z.number().int().min(0) });

export const cardSourceBody = z.object({ conversationId: idString, messageId: idString });

export const cardCreateBody = z.object({
  boardId: idString.optional(),
  title: text("card title", 200),
  description: z.string().max(10_000, "Keep the description to 10,000 characters or fewer.").optional(),
  source: cardSourceBody.optional(),
});

const optionalDay = dayKey.or(z.literal("")).nullable().optional();

export const cardUpdateBody = z.object({
  title: text("card title", 200).optional(),
  description: z.string().max(10_000, "Keep the description to 10,000 characters or fewer.").optional(),
  startOn: optionalDay,
  dueOn: optionalDay,
  priority: z.enum(["low", "medium", "high"], { message: "Choose Low, Medium or High." }).optional(),
  labelIds: z.array(idString).max(50).optional(),
  assigneeIds: z.array(idString).max(50).optional(),
});

/** An assignee asking to be taken off a card. The limits are RELIEF_REASON_MIN and _MAX in packages/shared. */
export const reliefBody = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Explain why in a few words, so the person who assigned you can decide.")
    .max(1000, "Keep the reason to 1,000 characters or fewer."),
});
/** `relieve: true` takes the person off the card and gives it to `assignTo` (null: nobody for now). */
export const reliefAnswerBody = z.object({ relieve: z.boolean(), assignTo: idString.nullable().default(null) });

export const cardMoveBody = z.object({ listId: idString, position: z.number().int().min(0) });

export const attachmentBody = z.object({
  name: text("file name", 200),
  sizeBytes: z.number().min(1, "That file is empty. Choose another file.").max(25 * 1024 * 1024, "Files can be up to 25 MB. Compress it or share a link instead."),
  mimeType: z.string().max(200).default("application/octet-stream"),
  /** The /v1/files row when the bytes went through a signed upload. */
  fileId: idString.optional(),
});

/** A file uploaded straight to the project's Files tab: its /v1/files row (owner module "card"), into a folder or the top level. */
export const projectFileBody = z.object({ fileId: idString, folderId: idString.nullish() });

// The Files tab's folders, shared by the project.
const folderName = z.string().trim().min(1, "Name the folder.").max(80, "Keep the name under 80 characters.");
export const projectExplorerQuery = z.object({ folder: idString.optional() });
export const projectFolderBody = z.object({ name: folderName, parentId: idString.nullish() });
export const projectFolderPatch = z.object({ name: folderName.optional(), parentId: idString.nullish() });
/** `files=delete` confirms deleting the project files inside the folder too. */
export const projectFolderDeleteQuery = z.object({ files: z.literal("delete").optional() });
export const projectPlaceBody = z.object({
  items: z
    .array(z.object({ kind: z.enum(["file", "document"]), id: idString }))
    .min(1, "Choose at least one file.")
    .max(200, "Move at most 200 files at once."),
  folderId: idString.nullable(),
});

/** Project files to put on a card, picked from the Files tab. */
export const attachFilesBody = z.object({
  projectFileIds: z.array(idString).min(1, "Choose at least one file.").max(20, "Attach up to 20 files at a time."),
});

export const checklistItemBody = z.object({ text: text("checklist item", 200) });
export const checklistItemUpdateBody = z.object({
  text: text("checklist item", 200).optional(),
  done: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

export const commentBody = z.object({
  text: z
    .string({ error: "Write a comment before sending." })
    .trim()
    .min(1, "Write a comment before sending.")
    .max(5000, "Keep comments to 5,000 characters or fewer."),
});

export type ProjectCreateBody = z.infer<typeof projectCreateBody>;
export type ProjectUpdateBody = z.infer<typeof projectUpdateBody>;
export type CardUpdateBody = z.infer<typeof cardUpdateBody>;

/** Most cards one lane page returns, and how many a lane shows before "Load more". */
export const LANE_PAGE_MAX = 50;
export const LANE_PAGE_DEFAULT = 20;

/** `GET /v1/boards/:id?perLane=20`: send only the first N cards of each lane. Leave out for every card. */
export const boardQuery = z.object({
  perLane: z.coerce.number().int("Use a whole number.").min(1, "Ask for at least 1 card.").max(LANE_PAGE_MAX, `Ask for ${LANE_PAGE_MAX} cards or fewer.`).optional(),
});

/** `GET /v1/lists/:id/cards?offset=20&limit=20`: the next page of one lane. */
export const laneCardsQuery = z.object({
  offset: z.coerce.number().int("Use a whole number.").min(0, "Start at 0 or more.").default(0),
  limit: z.coerce.number().int("Use a whole number.").min(1, "Ask for at least 1 card.").max(LANE_PAGE_MAX, `Ask for ${LANE_PAGE_MAX} cards or fewer.`).default(LANE_PAGE_DEFAULT),
});
