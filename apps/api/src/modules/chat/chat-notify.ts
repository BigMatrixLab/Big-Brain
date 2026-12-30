import { BOT_ID } from "./text";
import { quickReplies } from "./quick-replies";
import type { Db } from "@big-brain/db";
import type { BatchItem } from "drizzle-orm/batch";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import type { Env } from "../../env";
import { notifyItems } from "../../common/notify";
import type { ConversationRow } from "./access";
import type { WriteMeta } from "./do-types";

/*
 * Notifications for a new message: mentions and @everyone, direct messages and
 * thread replies. People who chose "all messages" for a channel also get one for every message there. Muted members get none. A person gets one notification per
 * message, the strongest first: mention, then reply (in a thread or to your message), then direct message.
 */

export const channelLink = (conversationId: string) => `/chat/?c=${encodeURIComponent(conversationId)}`;

export interface MemberLite {
  userId: string;
  muted: boolean;
  notifyLevel: "all" | "mentions" | "nothing";
}

function preview(text: string, hasFiles: boolean, mediaLabel: string | undefined): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return mediaLabel ?? (hasFiles ? "Sent a file" : "");
  return t.length > 140 ? `${t.slice(0, 137)}...` : t;
}

export async function messageNotifications(
  db: Db,
  env: Env,
  input: { conv: ConversationRow; author: { id: string; name: string }; meta: WriteMeta; members: MemberLite[]; hasFiles: boolean; mediaLabel?: string },
): Promise<BatchItem<"sqlite">[]> {
  const { conv, author, meta, members } = input;
  const muted = new Set(members.filter((m) => m.muted).map((m) => m.userId));
  const memberIds = new Set(members.map((m) => m.userId));
  const link = channelLink(conv.id);
  const body = preview(meta.text, input.hasFiles, input.mediaLabel);
  const where = conv.kind === "dm" ? "" : ` in #${conv.name}`;
  const audience = meta.audienceIds ? new Set(meta.audienceIds) : null;
  // A secret message notifies only the people who can see it.
  const open = (ids: Iterable<string>) => [...new Set(ids)].filter((id) => id !== author.id && !muted.has(id) && (!audience || audience.has(id)));

  let mentionAudience: string[] = [];
  if (meta.mentionsEveryone) {
    if (conv.kind === "company") {
      const active = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.status, "active")).all();
      mentionAudience = active.map((u) => u.id);
    } else {
      mentionAudience = [...memberIds];
    }
  } else {
    mentionAudience = meta.mentionIds.filter((id) => conv.kind === "company" || memberIds.has(id));
  }
  const mentioned = new Set(open(mentionAudience));
  const items: BatchItem<"sqlite">[] = [];
  // Reply buttons on the push: only for messages in the channel itself (a reply would land in the channel, not a thread),
  // never for secret messages, and never when the text is empty (a file or media only).
  const canReply = meta.inChannel && !audience && meta.text.trim().length > 0;
  const reply = canReply ? { conversationId: conv.id, replies: quickReplies(meta.text) } : undefined;
  const send = async (kind: "mention" | "thread_reply" | "direct_message" | "channel_message" | "urgent_message", recipients: string[], title: string, answerable = true) => {
    if (recipients.length === 0) return;
    const push = reply && answerable ? { reply } : true;
    items.push(...(await notifyItems(db, env, { recipientIds: recipients, kind, title, body, link, actorId: author.id, push })));
  };

  // Urgent goes to everyone who can see the message and ignores their level and mute. They get this one notification instead of the usual ones.
  if (meta.urgent) {
    let everyone: string[];
    if (conv.kind === "company" && !audience) {
      everyone = (await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.status, "active")).all()).map((u) => u.id);
    } else {
      everyone = [...memberIds];
    }
    const recipients = [...new Set(everyone)].filter((id) => id !== author.id && (!audience || audience.has(id)));
    await send("urgent_message", recipients, `${author.name} sent an urgent message${where}`, false);
    return items;
  }
  if (conv.kind === "dm") {
    await send("direct_message", open(memberIds), `${author.name} sent you a message`);
    return items;
  }
  await send("mention", [...mentioned], `${author.name} mentioned you${where}`);
  // The person whose message this answers hears about it, like a mention, unless they muted the channel.
  const answered = meta.replyToAuthorId && (conv.kind === "company" || memberIds.has(meta.replyToAuthorId)) ? open([meta.replyToAuthorId]).filter((id) => id !== BOT_ID && !mentioned.has(id)) : [];
  await send("thread_reply", answered, `${author.name} replied to you${where}`);
  const replied = new Set(open(meta.threadParticipantIds).filter((id) => !mentioned.has(id)));
  await send("thread_reply", [...replied], `${author.name} replied in a thread${where}`, false);
  // "All messages": everyone who asked for it, except those already told about this one above. Thread-only replies are not channel messages.
  if (meta.inChannel) {
    const everyMessage = members.filter((mm) => mm.notifyLevel === "all").map((mm) => mm.userId);
    await send("channel_message", open(everyMessage).filter((id) => !mentioned.has(id) && !replied.has(id) && !answered.includes(id)), `${author.name} wrote${where}`);
  }
  return items;
}
