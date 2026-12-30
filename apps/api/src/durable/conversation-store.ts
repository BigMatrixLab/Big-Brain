import { chunk } from "../modules/chat/ids";
import type { DoSearchFilter } from "../modules/chat/do-types";

/*
 * SQL for one conversation's Durable Object storage (docs/08-database, "Chat").
 * Nothing here knows about people or permissions: the Worker checked those.
 */

export type MessageRow = {
  id: string;
  author_id: string | null;
  client_id: string | null;
  kind: string;
  system_event: string | null;
  body: string;
  mentions: string;
  mentions_everyone: number;
  is_bot: number;
  media: string | null;
  attachments: string;
  thread_root_id: string | null;
  also_in_channel: number;
  edited_at: number | null;
  deleted_at: number | null;
  deleted_by: string | null;
  created_at: number;
  /** Secret messages: JSON array of the person ids who can see it (the author included). Null for everyone. */
  audience: string | null;
  /** 1 when the author marked it urgent: it reaches everyone however they set notifications. */
  urgent: number;
  /** The message this one answers in the channel. */
  reply_to_id: string | null;
};

export type ReactionRow = { message_id: string; user_id: string; emoji: string; reacted_at: number };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, author_id TEXT, client_id TEXT, kind TEXT NOT NULL, system_event TEXT,
  body TEXT NOT NULL, mentions TEXT NOT NULL DEFAULT '[]', mentions_everyone INTEGER NOT NULL DEFAULT 0,
  is_emoji_only INTEGER NOT NULL DEFAULT 0, is_bot INTEGER NOT NULL DEFAULT 0, media TEXT,
  attachments TEXT NOT NULL DEFAULT '[]', thread_root_id TEXT, also_in_channel INTEGER NOT NULL DEFAULT 0,
  edited_at INTEGER, deleted_at INTEGER, deleted_by TEXT, created_at INTEGER NOT NULL, audience TEXT, urgent INTEGER NOT NULL DEFAULT 0, reply_to_id TEXT
);
CREATE INDEX IF NOT EXISTS messages_created_idx ON messages (created_at, id);
CREATE INDEX IF NOT EXISTS messages_thread_idx ON messages (thread_root_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS messages_client_idx ON messages (author_id, client_id) WHERE client_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS message_edits (message_id TEXT NOT NULL, old_body TEXT NOT NULL, edited_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reactions (
  message_id TEXT NOT NULL, user_id TEXT NOT NULL, emoji TEXT NOT NULL, reacted_at INTEGER NOT NULL, removed_at INTEGER,
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE TABLE IF NOT EXISTS poll_votes (
  message_id TEXT NOT NULL, user_id TEXT NOT NULL, option_idx INTEGER NOT NULL, voted_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id, option_idx)
);
CREATE TABLE IF NOT EXISTS pins (
  message_id TEXT NOT NULL, pinned_by TEXT NOT NULL, pinned_at INTEGER NOT NULL, unpinned_by TEXT, unpinned_at INTEGER
);
CREATE INDEX IF NOT EXISTS pins_message_idx ON pins (message_id);
CREATE TABLE IF NOT EXISTS thread_reads (
  root_id TEXT NOT NULL, user_id TEXT NOT NULL, seen_at INTEGER NOT NULL, PRIMARY KEY (root_id, user_id)
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const COLUMNS =
  "id, author_id, client_id, kind, system_event, body, mentions, mentions_everyone, is_bot, media, attachments, thread_root_id, also_in_channel, edited_at, deleted_at, deleted_by, created_at, audience, urgent, reply_to_id";

const IN_CHANNEL = "(thread_root_id IS NULL OR also_in_channel = 1)";

/** A message is visible when it is for everyone, or the viewer is in its audience (secret messages). Takes one parameter: the viewer. */
const VISIBLE = "(audience IS NULL OR EXISTS (SELECT 1 FROM json_each(messages.audience) WHERE json_each.value = ?))";

/** Whether a viewer may see a message. */
export function canSee(row: Pick<MessageRow, "audience">, viewerId: string): boolean {
  if (row.audience === null) return true;
  try {
    const ids: unknown = JSON.parse(row.audience);
    return Array.isArray(ids) && ids.includes(viewerId);
  } catch {
    return false;
  }
}

function marks(n: number): string {
  return new Array(n).fill("?").join(",");
}

export class ConversationStore {
  constructor(private readonly sql: SqlStorage) {}

  migrate(): void {
    this.sql.exec(SCHEMA);
    // Older conversations were created before secret messages.
    const columns = this.sql.exec<{ name: string }>("PRAGMA table_info(messages)").toArray();
    if (!columns.some((c) => c.name === "audience")) this.sql.exec("ALTER TABLE messages ADD COLUMN audience TEXT");
    if (!columns.some((c) => c.name === "urgent")) this.sql.exec("ALTER TABLE messages ADD COLUMN urgent INTEGER NOT NULL DEFAULT 0");
    if (!columns.some((c) => c.name === "reply_to_id")) this.sql.exec("ALTER TABLE messages ADD COLUMN reply_to_id TEXT");
  }

  getMeta(key: string): string | null {
    const row = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = ?", key).toArray()[0];
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.sql.exec("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value);
  }

  isEmpty(): boolean {
    return this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM messages").one().n === 0;
  }

  get(id: string): MessageRow | undefined {
    return this.sql.exec<MessageRow>(`SELECT ${COLUMNS} FROM messages WHERE id = ?`, id).toArray()[0];
  }

  getMany(ids: string[]): Map<string, MessageRow> {
    const out = new Map<string, MessageRow>();
    for (const part of chunk([...new Set(ids)])) {
      for (const row of this.sql.exec<MessageRow>(`SELECT ${COLUMNS} FROM messages WHERE id IN (${marks(part.length)})`, ...part).toArray()) out.set(row.id, row);
    }
    return out;
  }

  byClientId(authorId: string, clientId: string): MessageRow | undefined {
    return this.sql.exec<MessageRow>(`SELECT ${COLUMNS} FROM messages WHERE author_id = ? AND client_id = ?`, authorId, clientId).toArray()[0];
  }

  newestCreatedAt(): number {
    return this.sql.exec<{ m: number | null }>("SELECT MAX(created_at) AS m FROM messages").one().m ?? 0;
  }

  insert(m: MessageRow, emojiOnly: boolean): void {
    this.sql.exec(
      `INSERT INTO messages (${COLUMNS}, is_emoji_only) VALUES (${marks(21)})`,
      m.id, m.author_id, m.client_id, m.kind, m.system_event, m.body, m.mentions, m.mentions_everyone, m.is_bot,
      m.media, m.attachments, m.thread_root_id, m.also_in_channel, m.edited_at, m.deleted_at, m.deleted_by, m.created_at, m.audience, m.urgent, m.reply_to_id,
      emojiOnly ? 1 : 0,
    );
  }

  /** Newest first, `limit` rows of the channel list (roots and thread replies sent to the channel), older than the cursor row. */
  page(limit: number, before: MessageRow | null, viewerId: string): MessageRow[] {
    if (before) {
      return this.sql
        .exec<MessageRow>(
          `SELECT ${COLUMNS} FROM messages WHERE ${IN_CHANNEL} AND ${VISIBLE} AND (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT ?`,
          viewerId, before.created_at, before.created_at, before.id, limit,
        )
        .toArray();
    }
    return this.sql.exec<MessageRow>(`SELECT ${COLUMNS} FROM messages WHERE ${IN_CHANNEL} AND ${VISIBLE} ORDER BY created_at DESC, id DESC LIMIT ?`, viewerId, limit).toArray();
  }

  replies(rootId: string, viewerId: string): MessageRow[] {
    return this.sql.exec<MessageRow>(`SELECT ${COLUMNS} FROM messages WHERE thread_root_id = ? AND ${VISIBLE} ORDER BY created_at, id`, rootId, viewerId).toArray();
  }

  /** Authors of a thread's replies (deleted ones included: they took part). */
  replyAuthors(rootId: string): string[] {
    return this.sql
      .exec<{ author_id: string }>("SELECT DISTINCT author_id FROM messages WHERE thread_root_id = ? AND author_id IS NOT NULL", rootId)
      .toArray()
      .map((r) => r.author_id);
  }

  latestInChannel(viewerId: string): MessageRow | undefined {
    return this.sql.exec<MessageRow>(`SELECT ${COLUMNS} FROM messages WHERE ${IN_CHANNEL} AND ${VISIBLE} ORDER BY created_at DESC, id DESC LIMIT 1`, viewerId).toArray()[0];
  }

  /** For "Mark as unread": the visible channel message before `row`, and how many from other people are at or after it. */
  unreadFrom(row: MessageRow, viewerId: string): { previousId: string | null; count: number } {
    const previous = this.sql
      .exec<{ id: string }>(
        `SELECT id FROM messages WHERE ${IN_CHANNEL} AND ${VISIBLE} AND (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT 1`,
        viewerId, row.created_at, row.created_at, row.id,
      )
      .toArray()[0];
    const counted = this.sql
      .exec<{ n: number }>(
        `SELECT COUNT(*) AS n FROM messages WHERE ${IN_CHANNEL} AND ${VISIBLE} AND deleted_at IS NULL AND kind != 'system' AND (author_id IS NULL OR author_id != ?) AND (created_at > ? OR (created_at = ? AND id >= ?))`,
        viewerId, viewerId, row.created_at, row.created_at, row.id,
      )
      .toArray()[0];
    return { previousId: previous?.id ?? null, count: counted?.n ?? 0 };
  }

  /**
   * Case-insensitive text search, newest first, narrowed by the filters (who wrote it, what it has, when).
   * Deleted messages and system lines never match. With no text, only the filters apply.
   */
  search(q: string, limit: number, viewerId: string, filter: DoSearchFilter = {}): MessageRow[] {
    const where = ["deleted_at IS NULL", "kind != 'system'", VISIBLE];
    const args: (string | number)[] = [viewerId];
    if (q) {
      where.push("body LIKE ? ESCAPE '\\'");
      args.push(`%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`);
    }
    if (filter.authorIds) {
      where.push(`author_id IN (${marks(filter.authorIds.length || 1)})`);
      args.push(...(filter.authorIds.length ? filter.authorIds : [""]));
    }
    for (const has of filter.has ?? []) {
      if (has === "file") where.push("attachments != '[]'");
      else if (has === "image") where.push("attachments LIKE '%\"mimeType\":\"image/%'");
      else if (has === "document") where.push("EXISTS (SELECT 1 FROM json_each(messages.attachments) WHERE json_extract(value, '$.mimeType') NOT LIKE 'image/%')");
      else if (has === "link") where.push("(body LIKE '%http://%' OR body LIKE '%https://%')");
      else if (has === "pinned") where.push("EXISTS (SELECT 1 FROM pins WHERE pins.message_id = messages.id AND pins.unpinned_at IS NULL)");
      else where.push(`media LIKE '%"kind":"${has}"%'`);
    }
    if (filter.urgent) where.push("urgent = 1");
    if (filter.afterMs !== undefined) {
      where.push("created_at >= ?");
      args.push(filter.afterMs);
    }
    if (filter.beforeMs !== undefined) {
      where.push("created_at < ?");
      args.push(filter.beforeMs);
    }
    return this.sql
      .exec<MessageRow>(`SELECT ${COLUMNS} FROM messages WHERE ${where.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT ?`, ...args, limit)
      .toArray();
  }

  /** Rewrites a system line in place (a merged activity line): no edit history, no "edited" mark. */
  setBody(id: string, body: string): void {
    this.sql.exec("UPDATE messages SET body = ? WHERE id = ? AND kind = 'system'", body, id);
  }

  updateBody(id: string, body: string, mentions: string, everyone: boolean, emojiOnly: boolean, oldBody: string, at: number): void {
    this.sql.exec("INSERT INTO message_edits (message_id, old_body, edited_at) VALUES (?, ?, ?)", id, oldBody, at);
    this.sql.exec(
      "UPDATE messages SET body = ?, mentions = ?, mentions_everyone = ?, is_emoji_only = ?, edited_at = ? WHERE id = ?",
      body, mentions, everyone ? 1 : 0, emojiOnly ? 1 : 0, at, id,
    );
  }

  setDeleted(id: string, deletedAt: number | null, by: string | null): void {
    this.sql.exec("UPDATE messages SET deleted_at = ?, deleted_by = ? WHERE id = ?", deletedAt, by, id);
  }

  // --- Reactions ---

  /** Adds the person's reaction, or removes it when it is already there. */
  toggleReaction(messageId: string, userId: string, emoji: string, at: number): void {
    const row = this.sql
      .exec<{ removed_at: number | null }>("SELECT removed_at FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?", messageId, userId, emoji)
      .toArray()[0];
    if (!row) {
      this.sql.exec("INSERT INTO reactions (message_id, user_id, emoji, reacted_at) VALUES (?, ?, ?, ?)", messageId, userId, emoji, at);
    } else if (row.removed_at === null) {
      this.sql.exec("UPDATE reactions SET removed_at = ? WHERE message_id = ? AND user_id = ? AND emoji = ?", at, messageId, userId, emoji);
    } else {
      this.sql.exec("UPDATE reactions SET removed_at = NULL, reacted_at = ? WHERE message_id = ? AND user_id = ? AND emoji = ?", at, messageId, userId, emoji);
    }
  }

  insertReaction(messageId: string, userId: string, emoji: string, at: number): void {
    this.sql.exec("INSERT OR IGNORE INTO reactions (message_id, user_id, emoji, reacted_at) VALUES (?, ?, ?, ?)", messageId, userId, emoji, at);
  }

  reactionsFor(ids: string[]): ReactionRow[] {
    const out: ReactionRow[] = [];
    for (const part of chunk(ids)) {
      out.push(
        ...this.sql
          .exec<ReactionRow>(
            `SELECT message_id, user_id, emoji, reacted_at FROM reactions WHERE removed_at IS NULL AND message_id IN (${marks(part.length)}) ORDER BY reacted_at, rowid`,
            ...part,
          )
          .toArray(),
      );
    }
    return out;
  }

  // --- Who has read a thread ---

  threadReads(rootId: string): { user_id: string; seen_at: number }[] {
    return this.sql.exec<{ user_id: string; seen_at: number }>("SELECT user_id, seen_at FROM thread_reads WHERE root_id = ?", rootId).toArray();
  }

  setThreadRead(rootId: string, userId: string, at: number): void {
    this.sql.exec(
      "INSERT INTO thread_reads (root_id, user_id, seen_at) VALUES (?, ?, ?) ON CONFLICT (root_id, user_id) DO UPDATE SET seen_at = max(seen_at, excluded.seen_at)",
      rootId, userId, at,
    );
  }

  // --- Polls ---

  /** Replaces the person's picks on a poll. No picks removes their vote. */
  setPollVotes(messageId: string, userId: string, picks: number[], at: number): void {
    this.sql.exec("DELETE FROM poll_votes WHERE message_id = ? AND user_id = ?", messageId, userId);
    for (const idx of picks) this.sql.exec("INSERT INTO poll_votes (message_id, user_id, option_idx, voted_at) VALUES (?, ?, ?, ?)", messageId, userId, idx, at);
  }

  /** Votes of the given polls: message id to person id to option positions. */
  pollVotesFor(ids: string[]): Map<string, Record<string, number[]>> {
    const out = new Map<string, Record<string, number[]>>();
    for (const part of chunk(ids)) {
      const rows = this.sql
        .exec<{ message_id: string; user_id: string; option_idx: number }>(
          `SELECT message_id, user_id, option_idx FROM poll_votes WHERE message_id IN (${marks(part.length)})`,
          ...part,
        )
        .toArray();
      for (const r of rows) {
        const votes = out.get(r.message_id) ?? {};
        votes[r.user_id] = [...(votes[r.user_id] ?? []), r.option_idx];
        out.set(r.message_id, votes);
      }
    }
    return out;
  }

  setMedia(id: string, media: string): void {
    this.sql.exec("UPDATE messages SET media = ? WHERE id = ?", media, id);
  }

  // --- Pins ---

  setPinned(messageId: string, pinned: boolean, by: string, at: number): void {
    const active = this.isPinned(messageId);
    if (pinned && !active) this.sql.exec("INSERT INTO pins (message_id, pinned_by, pinned_at) VALUES (?, ?, ?)", messageId, by, at);
    if (!pinned && active) this.sql.exec("UPDATE pins SET unpinned_by = ?, unpinned_at = ? WHERE message_id = ? AND unpinned_at IS NULL", by, at, messageId);
  }

  isPinned(messageId: string): boolean {
    return this.sql.exec("SELECT 1 FROM pins WHERE message_id = ? AND unpinned_at IS NULL", messageId).toArray().length > 0;
  }

  pinnedAmong(ids: string[]): Set<string> {
    const out = new Set<string>();
    for (const part of chunk(ids)) {
      for (const r of this.sql
        .exec<{ message_id: string }>(`SELECT message_id FROM pins WHERE unpinned_at IS NULL AND message_id IN (${marks(part.length)})`, ...part)
        .toArray()) out.add(r.message_id);
    }
    return out;
  }

  /** Pinned, not deleted, newest message first. */
  pinned(viewerId: string): MessageRow[] {
    return this.sql
      .exec<MessageRow>(
        `SELECT ${COLUMNS} FROM messages WHERE deleted_at IS NULL AND ${VISIBLE} AND id IN (SELECT message_id FROM pins WHERE unpinned_at IS NULL) ORDER BY created_at DESC, id DESC`,
        viewerId,
      )
      .toArray();
  }

  pinnedCount(viewerId: string): number {
    return this.sql
      .exec<{ n: number }>(
        `SELECT COUNT(*) AS n FROM messages WHERE deleted_at IS NULL AND ${VISIBLE} AND id IN (SELECT message_id FROM pins WHERE unpinned_at IS NULL)`,
        viewerId,
      )
      .one().n;
  }

  /**
 * Reply count and newest reply time of each thread root. Deleted replies and secret replies do not count: the numbers are
 * shared by everyone who sees the root, so a hidden reply must not move them.
 */
  replyStats(rootIds: string[]): Map<string, { count: number; last: number }> {
    const out = new Map<string, { count: number; last: number }>();
    for (const part of chunk(rootIds)) {
      for (const r of this.sql
        .exec<{ root: string; n: number; last: number }>(
          `SELECT thread_root_id AS root, COUNT(*) AS n, MAX(created_at) AS last FROM messages WHERE deleted_at IS NULL AND audience IS NULL AND thread_root_id IN (${marks(part.length)}) GROUP BY thread_root_id`,
          ...part,
        )
        .toArray()) out.set(r.root, { count: r.n, last: r.last });
    }
    return out;
  }
}
