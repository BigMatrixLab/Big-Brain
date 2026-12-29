import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey, newPoll } from "@big-brain/shared";
import { URGENT_PER_DAY } from "@big-brain/types";
import type { ChatAttachment, ChatAttachmentInput, ChatClipMedia, ChatMedia, ChatMessageRecord, SendGifInput, SendPollInput } from "@big-brain/types";
import { invalid, rateLimited } from "../../common/errors";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { createUpload } from "../../common/files";
import { kickDispatcher } from "../../common/notify";
import type { Viewer } from "../../common/session";
import type { ConversationRow } from "./access";
import { messageNotifications, type MemberLite } from "./chat-notify";
import { callConversation } from "./do-client";
import type { DoWriteResult } from "./do-types";
import { newMessageStatements, type Statements } from "./read-state";

export interface PostInput {
  text: string;
  attachments?: ChatAttachmentInput[];
  threadRootId?: string;
  /** The message this one answers in the channel. */
  replyToId?: string;
  alsoInChannel?: boolean;
  clientId?: string;
  /** A clip from the library. Its title and length are read from the clips row, never from the client. */
  clipId?: string;
  /** A GIF from the library; the addresses were checked against the GIF hosts by validation. */
  gif?: SendGifInput;
  /** A poll to start. The close time is set here, from the duration. */
  poll?: SendPollInput;
  /** Secret message: only these people (and the author) see it. Checked here against the conversation's people. */
  secretTo?: string[];
  /** Notify everyone who can see it, whatever their level. Counts against the daily limit. */
  urgent?: boolean;
}

export interface PostResult {
  record: ChatMessageRecord;
  /** One upload target per attachment, in order: PUT the file's bytes to `uploadUrl`. */
  uploads: { fileId: string; uploadUrl: string }[];
}

/** Everyone chosen for a secret message must be able to read this conversation. Direct messages are already between two people. */
async function checkAudience(db: Db, conv: ConversationRow, authorId: string, chosen: string[]): Promise<string[]> {
  if (conv.kind === "dm") invalid("A direct message is already private. Send it as it is.", { secretTo: "Not for direct messages." });
  const ids = [...new Set(chosen.filter((id) => id !== authorId))];
  if (ids.length === 0) invalid("Choose at least one other person.", { secretTo: "Choose at least one other person." });
  const rows =
    conv.kind === "company"
      ? await db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, ids), eq(schema.users.status, "active"))).all()
      : await db
          .select({ id: schema.conversationMembers.userId })
          .from(schema.conversationMembers)
          .where(and(eq(schema.conversationMembers.conversationId, conv.id), inArray(schema.conversationMembers.userId, ids), isNull(schema.conversationMembers.leftAt)))
          .all();
  if (rows.length !== ids.length) invalid("Some of those people are not in this conversation.", { secretTo: "Choose people from this conversation." });
  return ids;
}

/**
 * The one way a message gets posted (a person in the app, or the system sending a DM):
 * writes it in the conversation's Durable Object, then updates unread state and
 * queues notifications in one D1 batch. Access and post rights are checked by the caller.
 */
export async function postMessage(
  c: Context<AppEnv>,
  conv: ConversationRow,
  author: Pick<Viewer, "id" | "name">,
  input: PostInput,
  /** Members already known to the caller (a DM's two people), to save a query. */
  knownMembers?: MemberLite[],
): Promise<PostResult> {
  const db = c.var.db;
  const attachments: ChatAttachment[] = [];
  const uploads: PostResult["uploads"] = [];
  if (input.attachments?.length) {
    const uploader = { id: author.id } as Viewer;
    for (const a of input.attachments) {
      const up = await createUpload(c, uploader, { fileName: a.name, contentType: a.mimeType, size: a.sizeBytes, ownerModule: "chat" });
      attachments.push({
        id: up.fileId,
        name: a.name.slice(0, 200),
        sizeBytes: a.sizeBytes,
        mimeType: a.mimeType,
        ...(a.width && a.height ? { width: a.width, height: a.height } : {}),
      });
      uploads.push({ fileId: up.fileId, uploadUrl: up.uploadUrl });
    }
  }

  let media: ChatClipMedia | ChatMedia | undefined;
  if (input.clipId) {
    const clip = await db.select({ id: schema.clips.id, title: schema.clips.title, durationMs: schema.clips.durationMs }).from(schema.clips).where(and(eq(schema.clips.id, input.clipId), isNull(schema.clips.deletedAt))).get();
    if (!clip) invalid("That clip was removed.", { clipId: "That clip was removed." });
    media = { kind: "clip", title: clip.title, clipId: clip.id, durationMs: clip.durationMs };
  }

  if (input.gif) {
    const g = input.gif;
    media = { kind: "gif", title: g.title.slice(0, 200), url: g.url, previewUrl: g.previewUrl, width: g.width, height: g.height };
  }

  if (input.poll) {
    const poll = newPoll(input.poll, Date.now());
    media = { kind: "poll", title: poll.question, poll };
  }
  // A poll's text is its question, so previews, notifications and search can read it. The poll card hides it.
  const text = input.poll && !input.text.trim() ? `Poll: ${input.poll.question}` : input.text;

  const day = dhakaDayKey(Date.now());
  if (input.urgent) {
    const used = await db.select({ n: schema.urgentUses.count }).from(schema.urgentUses).where(and(eq(schema.urgentUses.userId, author.id), eq(schema.urgentUses.day, day))).get();
    if ((used?.n ?? 0) >= URGENT_PER_DAY) rateLimited(`You have sent ${URGENT_PER_DAY} urgent messages today. Send this one as a normal message, or try again tomorrow.`);
  }
  const audience = input.secretTo ? await checkAudience(db, conv, author.id, input.secretTo) : undefined;
  const result = await callConversation<DoWriteResult>(c, conv.id, author.id, {
    op: "send",
    text,
    attachments,
    ...(media ? { media } : {}),
    ...(input.threadRootId ? { threadRootId: input.threadRootId } : {}),
    ...(input.replyToId ? { replyToId: input.replyToId } : {}),
    ...(input.alsoInChannel ? { alsoInChannel: true } : {}),
    ...(input.clientId ? { clientId: input.clientId } : {}),
    ...(audience ? { audience } : {}),
    ...(input.urgent ? { urgent: true } : {}),
  });
  if (!result.meta.created) return { record: result.record, uploads: [] };

  const members =
    knownMembers ??
    (await db
      .select({ userId: schema.conversationMembers.userId, muted: schema.conversationMembers.muted, notifyLevel: schema.conversationMembers.notifyLevel })
      .from(schema.conversationMembers)
      .where(and(eq(schema.conversationMembers.conversationId, conv.id), isNull(schema.conversationMembers.leftAt)))
      .all());
  const notifications = await messageNotifications(db, c.env, { conv, author, meta: result.meta, members, hasFiles: attachments.length > 0, mediaLabel: media?.kind === "clip" ? "Sent a clip" : media?.kind === "gif" ? "Sent a GIF" : undefined });
  const fileRows = attachments.map((a) => db.insert(schema.chatAttachments).values({ fileId: a.id, conversationId: conv.id, uploadedBy: author.id, createdAt: result.meta.createdAt }));
  const urgentCount = result.meta.urgent
    ? [
        db
          .insert(schema.urgentUses)
          .values({ userId: author.id, day, count: 1 })
          .onConflictDoUpdate({ target: [schema.urgentUses.userId, schema.urgentUses.day], set: { count: sql`${schema.urgentUses.count} + 1` } }),
      ]
    : [];
  const statements = [...newMessageStatements(db, conv, author.id, result.meta, result.record.id), ...fileRows, ...urgentCount, ...notifications] as Statements;
  await db.batch(statements);
  if (notifications.length > 0) kickDispatcher(c.env, c.executionCtx);
  return { record: result.record, uploads };
}
