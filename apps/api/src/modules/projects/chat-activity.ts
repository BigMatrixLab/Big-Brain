import type { Context } from "hono";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { postProjectActivity } from "../chat/service";

/*
 * The project channel's event lines for this module (chat/project-activity.ts): one per change, after it is saved.
 * The card reference ("SCR-42") shows as a card chip in the channel.
 */

/**
 * "Farhan Mahmud created SCR-42 in To do". The card is named by its reference only: the channel draws it as a chip
 * with the title, so the title is not repeated in the text.
 */
export function cardActivity(c: Context<AppEnv>, viewer: Viewer, card: { projectId: string; reference: string }, verb: string, tail = ""): Promise<void> {
  return postProjectActivity(c, viewer.id, { projectId: card.projectId, head: `${viewer.name} ${verb} ${card.reference}${tail}` });
}

/**
 * "Farhan Mahmud updated SCR-42: set the due date to 20 Nov 2026; assigned Misbah Khan". Edits by the same person to
 * the same card within 5 minutes join one line.
 */
export function cardEditActivity(c: Context<AppEnv>, viewer: Viewer, card: { id: string; projectId: string; reference: string }, summaries: string[]): Promise<void> {
  // The Activity tab's wording is about "this card"; in the channel the card is named at the start.
  const detail = summaries.map((s) => s.replace("this card", "it")).join("; ");
  return postProjectActivity(c, viewer.id, { projectId: card.projectId, head: `${viewer.name} updated ${card.reference}`, detail, mergeKey: `card:${card.id}:${viewer.id}` });
}

/** Any other line about the project: "Farhan Mahmud uploaded budget.xlsx to Files". */
export function projectActivity(c: Context<AppEnv>, viewer: Viewer, projectId: string, what: string): Promise<void> {
  return postProjectActivity(c, viewer.id, { projectId, head: `${viewer.name} ${what}` });
}
