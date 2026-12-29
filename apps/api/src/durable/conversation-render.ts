import { createDb, schema } from "@big-brain/db";
import type { ChatAttachment, ChatMedia, ChatMessageRecord, ChatPerson, ChatReplyTo, ChatSystemEvent } from "@big-brain/types";
import { BOT_ID, isEmojiOnly } from "../modules/chat/text";
import { and, eq, isNull } from "drizzle-orm";
import type { Env } from "../env";
import { loadChatPeople } from "../modules/chat/people";
import { replyExcerpt, viewPoll } from "@big-brain/shared";
import { canSee, type ConversationStore, type MessageRow, type ReactionRow } from "./conversation-store";

/** Everything needed to turn stored rows into the ChatMessageRecord a viewer sees. */
export interface RenderData {
  people: Map<string, ChatPerson>;
  reactions: Map<string, ReactionRow[]>;
  pinned: Set<string>;
  /** Poll votes by message id. */
  votes: Map<string, Record<string, number[]>>;
  replies: Map<string, { count: number; last: number }>;
  /** The messages these rows answer, by id. */
  answered: Map<string, MessageRow>;
  /** Other members' last-read times, for "seen by". */
  readTimes: Map<string, number>;
}

function parseIds(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function loadRenderData(
  env: Env,
  store: ConversationStore,
  conversationId: string,
  rows: MessageRow[],
  opts: { origin: string; demo: boolean; needSeen: boolean },
): Promise<RenderData> {
  const ids = rows.map((r) => r.id);
  const reactionRows = store.reactionsFor(ids);
  const reactions = new Map<string, ReactionRow[]>();
  for (const r of reactionRows) reactions.set(r.message_id, [...(reactions.get(r.message_id) ?? []), r]);
  const personIds = new Set<string>();
  for (const r of rows) {
    if (r.author_id) personIds.add(r.author_id);
    for (const id of parseIds(r.mentions)) personIds.add(id);
  }
  const answered = store.getMany(rows.flatMap((r) => r.reply_to_id ?? []));
  for (const r of answered.values()) if (r.author_id) personIds.add(r.author_id);
  for (const r of reactionRows) personIds.add(r.user_id);
  const db = createDb(env.DB);
  const people = await loadChatPeople(db, opts.origin, [...personIds], opts.demo);
  const readTimes = new Map<string, number>();
  if (opts.needSeen) {
    const members = await db
      .select({ userId: schema.conversationMembers.userId, at: schema.conversationMembers.lastReadAt })
      .from(schema.conversationMembers)
      .where(and(eq(schema.conversationMembers.conversationId, conversationId), isNull(schema.conversationMembers.leftAt)))
      .all();
    for (const m of members) readTimes.set(m.userId, m.at ?? 0);
  }
  return {
    people,
    reactions,
    pinned: store.pinnedAmong(ids),
    votes: store.pollVotesFor(rows.filter((r) => r.kind === "poll").map((r) => r.id)),
    replies: store.replyStats(rows.filter((r) => r.thread_root_id === null).map((r) => r.id)),
    answered,
    readTimes,
  };
}

/** The message a reply answers, as this viewer may see it. */
function replyTo(m: MessageRow, viewerId: string, data: RenderData): ChatReplyTo | null {
  const row = m.deleted_at === null && m.reply_to_id ? data.answered.get(m.reply_to_id) : undefined;
  if (!row || !canSee(row, viewerId)) return null;
  const deleted = row.deleted_at !== null;
  const bot = row.author_id === BOT_ID;
  return {
    id: row.id,
    authorId: bot ? null : row.author_id,
    authorName: (row.author_id && data.people.get(row.author_id)?.name) || "Someone",
    text: deleted ? "" : replyExcerpt({ text: row.body, attachments: JSON.parse(row.attachments) as ChatAttachment[], media: row.media ? (JSON.parse(row.media) as ChatMedia) : null }),
    deleted,
  };
}

/** The record as one viewer sees it: their own reactions, their own "seen by" count. */
export function toRecord(m: MessageRow, viewerId: string, data: RenderData): ChatMessageRecord {
  const deleted = m.deleted_at !== null;
  const bot = m.author_id === BOT_ID || m.is_bot === 1;
  const text = deleted ? "" : m.body;
  const stored = m.media ? (JSON.parse(m.media) as ChatMedia) : null;
  const media = stored?.kind === "poll" && stored.poll ? { ...stored, poll: viewPoll(stored.poll, data.votes.get(m.id) ?? {}, viewerId, Date.now()) } : stored;
  const attachments = JSON.parse(m.attachments) as ChatAttachment[];
  const mentionIds = deleted ? [] : parseIds(m.mentions);
  const stats = data.replies.get(m.id);
  const baseClutter = m.kind === "system" || bot || media !== null || isEmojiOnly(text);
  let seenCount: number | null = null;
  if (m.author_id === viewerId) {
    let n = 0;
    const audience = m.audience === null ? null : new Set(parseIds(m.audience));
    for (const [userId, at] of data.readTimes) if (userId !== viewerId && at >= m.created_at && (!audience || audience.has(userId))) n += 1;
    seenCount = n;
  }
  const reactions = new Map<string, string[]>();
  if (!deleted) for (const r of data.reactions.get(m.id) ?? []) reactions.set(r.emoji, [...(reactions.get(r.emoji) ?? []), r.user_id]);
  return {
    id: m.id,
    channelId: m.id.slice(0, m.id.indexOf(".")),
    threadRootId: m.thread_root_id,
    alsoInChannel: m.also_in_channel === 1,
    replyTo: replyTo(m, viewerId, data),
    kind: m.kind === "system" ? "system" : "message",
    systemEvent: m.kind === "system" ? (m.system_event as ChatSystemEvent | null) : null,
    author: m.author_id ? (data.people.get(m.author_id) ?? null) : null,
    bot,
    text,
    mentions: mentionIds.flatMap((id) => {
      const p = data.people.get(id);
      return p ? [{ id, handle: p.handle, name: p.name }] : [];
    }),
    mentionsEveryone: !deleted && m.mentions_everyone === 1,
    attachments: deleted ? [] : attachments,
    media: deleted ? null : media,
    reactions: [...reactions].map(([emoji, userIds]) => ({
      emoji,
      count: userIds.length,
      mine: userIds.includes(viewerId),
      names: userIds.filter((id) => id !== viewerId).map((id) => data.people.get(id)?.name ?? "Someone"),
    })),
    replyCount: stats?.count ?? 0,
    lastReplyAt: stats ? new Date(stats.last).toISOString() : null,
    pinned: !deleted && data.pinned.has(m.id),
    clutter: baseClutter && !stats,
    createdAt: new Date(m.created_at).toISOString(),
    editedAt: m.edited_at === null ? null : new Date(m.edited_at).toISOString(),
    deletedAt: m.deleted_at === null ? null : new Date(m.deleted_at).toISOString(),
    seenCount,
    secretTo: m.audience === null ? null : parseIds(m.audience),
    urgent: m.urgent === 1,
  };
}
