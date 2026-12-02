import { excerptAround, findReference } from "@big-brain/shared";
import type { Db } from "@big-brain/db";
import type { CardChatMention, CardDiscussResult, ChatMessageRecord } from "@big-brain/types";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { forbidden } from "../../common/errors";
import type { Viewer } from "../../common/session";
import { canRead, findConversation, findMember, requireAccess, type ConversationRow } from "./access";
import { callConversation } from "./do-client";
import { postMessage } from "./post";
import { projectConversationId } from "./ids";

/*
 * Chat services for the cross-module actions (docs/01-product/connected-plan.md, Phase 3).
 * Re-exported from service.ts; other modules import them from there.
 */

export interface ReadableConversation {
  id: string;
  name: string;
  kind: ConversationRow["kind"];
  projectId: string | null;
}

/** The conversation when the viewer may read it, otherwise null (2 queries at most). */
export async function readableConversation(db: Db, viewer: Viewer, conversationId: string): Promise<ReadableConversation | null> {
  const conv = await findConversation(db, conversationId);
  if (!conv) return null;
  const member = await findMember(db, conv.id, viewer.id);
  if (!canRead(conv, member, viewer)) return null;
  return { id: conv.id, name: conv.name, kind: conv.kind, projectId: conv.projectId };
}

/** Posts one message into a project's channel as the viewer. They must be able to read and post there. */
export async function postToProjectChannel(c: Context<AppEnv>, viewer: Viewer, projectId: string, text: string): Promise<CardDiscussResult> {
  const { conv, postRestriction } = await requireAccess(c, viewer, projectConversationId(projectId));
  if (postRestriction) forbidden(postRestriction);
  const { record } = await postMessage(c, conv, viewer, { text });
  return { conversationId: conv.id, messageId: record.id };
}

const MAX_MENTIONS = 10;

/**
 * Messages in a project's channel that mention a card reference such as "SCR-46", newest first, at most 10.
 * One Durable Object call (the channel's search), so it costs one subrequest.
 */
export async function mentionsOfReference(c: Context<AppEnv>, viewer: Viewer, projectId: string, reference: string): Promise<CardChatMention[]> {
  const { conv } = await requireAccess(c, viewer, projectConversationId(projectId));
  const records = await callConversation<ChatMessageRecord[]>(c, conv.id, viewer.id, { op: "search", q: reference });
  const out: CardChatMention[] = [];
  for (const record of records) {
    const hit = findReference(record.text, reference);
    if (!hit || record.deletedAt) continue;
    out.push({
      conversationId: conv.id,
      conversationName: conv.name,
      messageId: record.id,
      author: record.author ? { id: record.author.id, name: record.author.name, role: record.author.role, avatarUrl: record.author.avatarUrl } : null,
      excerpt: excerptAround(record.text, hit.index, hit.length),
      at: record.createdAt,
    });
    if (out.length === MAX_MENTIONS) break;
  }
  return out;
}
