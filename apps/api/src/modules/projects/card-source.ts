import type { Db } from "@big-brain/db";
import type { CardSource } from "@big-brain/types";
import { forbidden, invalid } from "../../common/errors";
import type { Viewer } from "../../common/session";
import { readableConversation } from "../chat/service";

/** Message ids are "<conversationId>.<ulid>", so a message belongs to the conversation its id starts with. */
function messageBelongsTo(messageId: string, conversationId: string): boolean {
  return messageId.startsWith(`${conversationId}.`) && messageId.length > conversationId.length + 1;
}

/**
 * A card may be made from a message in a conversation of its own project that the viewer can read.
 * Only ids are stored; the message itself lives in a Durable Object and is not looked up (saves a subrequest).
 */
export async function checkedSource(db: Db, viewer: Viewer, projectId: string, source: { conversationId: string; messageId: string }) {
  if (!messageBelongsTo(source.messageId, source.conversationId)) invalid("That message is not in that conversation.");
  const conv = await readableConversation(db, viewer, source.conversationId);
  if (!conv) forbidden("You cannot read that conversation, so you cannot make a card from it.");
  if (conv.projectId !== projectId) invalid("Make a card only from a message in this project's channel.");
  return source;
}

/** The card's source for the detail view: the name is null when the viewer can no longer read the conversation. */
export async function sourceOf(db: Db, viewer: Viewer, card: { sourceConversationId: string | null; sourceMessageId: string | null }): Promise<CardSource | null> {
  if (!card.sourceConversationId || !card.sourceMessageId) return null;
  const conv = await readableConversation(db, viewer, card.sourceConversationId);
  return { conversationId: card.sourceConversationId, conversationName: conv?.name ?? null, messageId: card.sourceMessageId };
}
