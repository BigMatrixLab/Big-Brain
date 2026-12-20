import type { Board, CardCreateInput, CardDetail, CardPriority, CardUpdateInput } from "@big-brain/types";

/*
 * The card form (add and edit), as plain functions: the draft a form starts from, its checks, and what it sends.
 * Kept apart from the modal so the rules can be tested without rendering it.
 */

export const CARD_TITLE_MAX = 200;
export const CARD_DESCRIPTION_MAX = 10_000;
/** A new card starts at Low, as on the server. */
export const DEFAULT_PRIORITY: CardPriority = "low";

export interface CardDraft {
  title: string;
  laneId: string;
  priority: CardPriority;
  labelIds: string[];
  assigneeIds: string[];
  /** "YYYY-MM-DD" or "". */
  startOn: string;
  dueOn: string;
  /** Markdown. */
  description: string;
}

export type CardDraftErrors = Partial<Record<"title" | "laneId" | "startOn" | "dueOn" | "description", string>>;

/** The first lane that is not a Done lane, where new work usually goes; the first lane when all are done. */
export function defaultLaneId(board: Board): string {
  return (board.lanes.find((l) => !l.done) ?? board.lanes[0])?.id ?? "";
}

/** A blank draft in `laneId` (or the default lane), or the card's own values to edit. */
export function cardDraft(board: Board, card: CardDetail | null, laneId?: string): CardDraft {
  if (card) {
    return {
      title: card.title,
      laneId: card.laneId,
      priority: card.priority,
      labelIds: card.labels.map((l) => l.id),
      assigneeIds: card.assignees.map((a) => a.id),
      startOn: card.startOn ?? "",
      dueOn: card.dueOn ?? "",
      description: card.description,
    };
  }
  return {
    title: "",
    laneId: laneId && board.lanes.some((l) => l.id === laneId) ? laneId : defaultLaneId(board),
    priority: DEFAULT_PRIORITY,
    labelIds: [],
    assigneeIds: [],
    startOn: "",
    dueOn: "",
    description: "",
  };
}

const cleanTitle = (title: string) => title.trim().replace(/\s+/g, " ");

export function validateCardDraft(d: CardDraft): CardDraftErrors {
  const errors: CardDraftErrors = {};
  const title = cleanTitle(d.title);
  if (!title) errors.title = "Type a title for the card.";
  else if (title.length > CARD_TITLE_MAX) errors.title = `Keep the title to ${CARD_TITLE_MAX} characters or fewer.`;
  if (!d.laneId) errors.laneId = "Pick a lane.";
  if (d.startOn && d.dueOn && d.startOn > d.dueOn) errors.startOn = "Set the start date on or before the due date.";
  if (d.description.length > CARD_DESCRIPTION_MAX) errors.description = "Keep the description to 10,000 characters or fewer.";
  return errors;
}

/** What creating sends: the title and description (the create call takes only these and the lane). */
export function cardCreateInput(d: CardDraft): CardCreateInput {
  const description = d.description.trim() ? d.description : undefined;
  return { laneId: d.laneId, title: cleanTitle(d.title), ...(description ? { description } : {}) };
}

/**
 * The fields to save, compared with `card` (the saved card; null for one just created with a title only).
 * Leaves out what did not change, so the card's history only lists real changes. Empty when nothing changed.
 * The lane is not here: moving is its own call.
 */
export function cardUpdateInput(d: CardDraft, card: CardDetail | null): CardUpdateInput {
  const input: CardUpdateInput = {};
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
  if (card) {
    if (cleanTitle(d.title) !== card.title) input.title = cleanTitle(d.title);
    if (d.description !== card.description) input.description = d.description;
  }
  if (d.priority !== (card?.priority ?? DEFAULT_PRIORITY)) input.priority = d.priority;
  if (!same(d.labelIds, card?.labels.map((l) => l.id) ?? [])) input.labelIds = d.labelIds;
  if (!same(d.assigneeIds, card?.assignees.map((a) => a.id) ?? [])) input.assigneeIds = d.assigneeIds;
  if ((d.startOn || null) !== (card?.startOn ?? null)) input.startOn = d.startOn || null;
  if ((d.dueOn || null) !== (card?.dueOn ?? null)) input.dueOn = d.dueOn || null;
  return input;
}

export function isEmptyUpdate(input: CardUpdateInput): boolean {
  return Object.keys(input).length === 0;
}
