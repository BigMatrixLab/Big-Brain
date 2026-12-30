import type { ChannelSummary, ChatMessagePage, ChatMessageRecord, ChatThread } from "@big-brain/types";
import { editMessageInput, messagesQuery, pollVoteInput, reactionInput, sendMessageInput } from "@big-brain/validation";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { forbidden } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import { markRemovedClips } from "../clips/service";
import { requireAccess, requireMessageAccess } from "./access";
import { callConversation } from "./do-client";
import type { DoPageResult, DoThreadResult, DoUnreadFromResult, DoWriteResult } from "./do-types";
import { postMessage } from "./post";
import { setUnreadFrom, unreadAdjustment } from "./read-state";
import { buildSummaries } from "./views";

/** Message routes: the conversation's message list and sending, and the per-message actions. */
export const messageRoutes = new Hono<AppEnv>();

messageRoutes.get("/v1/conversations/:id/messages", async (c) => {
  const viewer = requireViewer(c);
  const { conv } = await requireAccess(c, viewer, c.req.param("id"));
  const { before } = parseQuery(c, messagesQuery);
  const page = await callConversation<DoPageResult>(c, conv.id, viewer.id, { op: "messages", ...(before ? { before } : {}) });
  await markRemovedClips(c.var.db, page.items);
  return c.json(page satisfies ChatMessagePage);
});

messageRoutes.post("/v1/conversations/:id/messages", async (c) => {
  const viewer = requireViewer(c);
  const { conv, postRestriction } = await requireAccess(c, viewer, c.req.param("id"));
  if (postRestriction) forbidden(postRestriction);
  const input = await parseBody(c, sendMessageInput);
  const { record, uploads } = await postMessage(c, conv, viewer, input);
  // `uploads` is extra: where to PUT each attachment's bytes, in the order sent.
  return c.json(uploads.length > 0 ? { ...record, uploads } : record);
});

/** Vote on a poll: replaces your picks; an empty list takes your vote back. Closed polls refuse. */
messageRoutes.post("/v1/messages/:id/poll-votes", async (c) => {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id");
  const { conv, postRestriction } = await requireMessageAccess(c, viewer, messageId);
  if (postRestriction) forbidden(postRestriction);
  const { options } = await parseBody(c, pollVoteInput);
  const { record } = await callConversation<DoWriteResult>(c, conv.id, viewer.id, { op: "vote", messageId, options });
  return c.json(record);
});

/** End a poll before its time. Only the person who started it. */
messageRoutes.post("/v1/messages/:id/poll/close", async (c) => {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id");
  const { conv } = await requireMessageAccess(c, viewer, messageId);
  const { record } = await callConversation<DoWriteResult>(c, conv.id, viewer.id, { op: "closePoll", messageId });
  return c.json(record);
});

messageRoutes.get("/v1/conversations/:id/pins", async (c) => {
  const viewer = requireViewer(c);
  const { conv } = await requireAccess(c, viewer, c.req.param("id"));
  return c.json(await callConversation<ChatMessageRecord[]>(c, conv.id, viewer.id, { op: "pins" }));
});

messageRoutes.patch("/v1/messages/:id", async (c) => {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id");
  const { conv } = await requireMessageAccess(c, viewer, messageId);
  const { text } = await parseBody(c, editMessageInput);
  const { record } = await callConversation<DoWriteResult>(c, conv.id, viewer.id, { op: "edit", messageId, text });
  return c.json(record);
});

/** Delete and undo change what others have left to read, so their unread counts move by one. */
async function setDeleted(c: Context<AppEnv>, op: "delete" | "restore") {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id") ?? "";
  const { conv } = await requireMessageAccess(c, viewer, messageId);
  const { record, meta } = await callConversation<DoWriteResult>(c, conv.id, viewer.id, { op, messageId });
  if (meta.created && meta.inChannel) {
    await c.var.db.batch([unreadAdjustment(c.var.db, conv, viewer.id, meta.createdAt, op === "delete" ? -1 : 1, meta.audienceIds)]);
  }
  // A deleted message must not linger in anyone's Saved list: the row stays, the text goes.
  if (op === "delete") await c.var.db.update(schema.savedMessages).set({ excerpt: "" }).where(eq(schema.savedMessages.messageId, messageId));
  return c.json(record);
}

messageRoutes.delete("/v1/messages/:id", (c) => setDeleted(c, "delete"));
messageRoutes.post("/v1/messages/:id/restore", (c) => setDeleted(c, "restore"));

/** "Mark as unread": the channel shows unread again from this message. */
messageRoutes.post("/v1/messages/:id/unread", async (c) => {
  const viewer = requireViewer(c);
  const { conv } = await requireMessageAccess(c, viewer, c.req.param("id"));
  const at = await callConversation<DoUnreadFromResult>(c, conv.id, viewer.id, { op: "unreadFrom", messageId: c.req.param("id") });
  await c.var.db.batch([setUnreadFrom(c.var.db, conv, viewer.id, at)]);
  return c.json({ unreadCount: at.count });
});

messageRoutes.post("/v1/messages/:id/reactions", async (c) => {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id");
  const { conv } = await requireMessageAccess(c, viewer, messageId);
  const { emoji } = await parseBody(c, reactionInput);
  if (conv.archivedAt !== null) forbidden("This channel is archived. You can read it, but not react.");
  const { record } = await callConversation<DoWriteResult>(c, conv.id, viewer.id, { op: "react", messageId, emoji });
  return c.json(record);
});

messageRoutes.get("/v1/messages/:id/thread", async (c) => {
  const viewer = requireViewer(c);
  const { conv, member } = await requireMessageAccess(c, viewer, c.req.param("id"));
  const [thread, summaries] = await Promise.all([
    callConversation<DoThreadResult>(c, conv.id, viewer.id, { op: "thread", messageId: c.req.param("id") }),
    buildSummaries(c, viewer, [{ conv, member }]),
  ]);
  const s = summaries[0] as ChannelSummary;
  const result: ChatThread = {
    root: thread.root,
    replies: thread.replies,
    reads: thread.reads,
    channel: { id: s.id, kind: s.kind, name: s.name, canPost: s.canPost, postRestriction: s.postRestriction, archived: s.archived },
  };
  return c.json(result);
});

/** The viewer has read this thread to its end, so their avatar moves to its last reply. */
messageRoutes.post("/v1/messages/:id/thread/read", async (c) => {
  const viewer = requireViewer(c);
  const { conv, member } = await requireMessageAccess(c, viewer, c.req.param("id"));
  // An Admin looking into a project channel they are not in is not shown as a reader.
  if (member || conv.kind === "company") await callConversation(c, conv.id, viewer.id, { op: "seenThread", messageId: c.req.param("id") });
  return c.body(null, 204);
});

async function setPinned(c: Context<AppEnv>, pinned: boolean) {
  const viewer = requireViewer(c);
  const messageId = c.req.param("id") ?? "";
  const { conv, postRestriction } = await requireMessageAccess(c, viewer, messageId);
  if (postRestriction) forbidden(postRestriction);
  const { record } = await callConversation<DoWriteResult>(c, conv.id, viewer.id, { op: "pin", messageId, pinned });
  return c.json(record);
}

messageRoutes.post("/v1/messages/:id/pin", (c) => setPinned(c, true));
messageRoutes.delete("/v1/messages/:id/pin", (c) => setPinned(c, false));
