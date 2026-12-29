import type { ChannelGroups, ChannelSummary, ChatMessageRecord, ChatReplyTo, SendGifInput, SendPollInput } from "@big-brain/types";
import type { ChatMessageData, ChatMessageStatus } from "@big-brain/ui";
import { displayDayKey, replyExcerpt } from "@big-brain/shared";

/* Pure helpers for the Chat page: turning API records into what the UI draws. */

/** "#scriptor" for channels, the people's names for a DM. */
export function channelTitle(channel: Pick<ChannelSummary, "kind" | "name">): string {
  return channel.kind === "dm" ? channel.name : `#${channel.name}`;
}

/** The channel list in the order it is shown, for Alt+Up and Alt+Down. */
export function channelOrder(groups: Pick<ChannelGroups, "projects" | "company" | "private" | "direct">): ChannelSummary[] {
  return [...groups.projects, ...groups.company, ...groups.private, ...groups.direct];
}

/** The next (1) or previous (-1) channel, wrapping around. */
export function adjacentChannel(order: string[], current: string | null, direction: 1 | -1): string | null {
  if (order.length === 0) return null;
  const at = current ? order.indexOf(current) : -1;
  if (at < 0) return order[direction === 1 ? 0 : order.length - 1] ?? null;
  return order[(at + direction + order.length) % order.length] ?? null;
}

/** Filters every section by channel name, or by the people in a DM. */
export function filterChannels<T extends Pick<ChannelGroups, "projects" | "company" | "private" | "direct">>(
  groups: T,
  query: string,
): T {
  const q = query.trim().toLowerCase().replace(/^#/, "");
  if (!q) return groups;
  const keep = (c: ChannelSummary) =>
    c.name.toLowerCase().includes(q) || c.people.some((p) => p.name.toLowerCase().includes(q));
  return {
    ...groups,
    projects: groups.projects.filter(keep),
    company: groups.company.filter(keep),
    private: groups.private.filter(keep),
    direct: groups.direct.filter(keep),
  };
}

/** A message the viewer is sending, kept on screen until the server confirms it. */
export interface PendingMessage {
  clientId: string;
  text: string;
  attachments: { id: string; name: string; sizeBytes: number; mimeType: string; width?: number; height?: number; file?: Blob }[];
  createdAt: string;
  status: "sending" | "failed";
  /** A clip from the library, sent with empty text. */
  clip?: { id: string; title: string; durationMs: number };
  /** A GIF from the library, sent with empty text. */
  gif?: SendGifInput;
  /** A poll, sent with empty text. */
  poll?: SendPollInput;
  /** Secret message: who can see it. */
  secretTo?: string[];
  /** Urgent: notifies everyone who can see it. */
  urgent?: boolean;
  /** The message it answers. */
  replyTo?: ChatReplyTo;
}

export const DELETED_TEXT = "Message deleted";

/** What one row shows. `record` is missing for messages still being sent. */
export interface ViewMessage {
  data: ChatMessageData;
  record?: ChatMessageRecord;
  pending?: PendingMessage;
  deleted: boolean;
  clutter: boolean;
  own: boolean;
}

function mediaText(record: ChatMessageRecord): string {
  if (!record.media) return record.text;
  // A clip draws its own player with the title, so the row text stays the message text (often empty).
  if (record.media.kind === "clip") return record.text;
  // A GIF with its picture draws as a picture under the message; older ones keep a text label.
  if (record.media.kind === "gif" && record.media.url) return record.text;
  // A poll draws its own card; its text is only the question for previews and search.
  if (record.media.kind === "poll") return "";
  const label = record.media.kind === "gif" ? "GIF" : record.media.kind === "sticker" ? "Sticker" : "Sound effect";
  return `${label}: ${record.media.title}`;
}

/** What a reply to this message shows of it. */
export function replyToOf(record: ChatMessageRecord): ChatReplyTo {
  const deleted = record.deletedAt !== null;
  return { id: record.id, authorId: record.bot ? null : (record.author?.id ?? null), authorName: record.author?.name ?? "Someone", text: deleted ? "" : replyExcerpt(record), deleted };
}

/** Replies carry a copy of the line they answer. When that message is loaded, show it as it is now: edited, or deleted. */
export function withFreshReplies(records: ChatMessageRecord[]): ChatMessageRecord[] {
  if (!records.some((r) => r.replyTo)) return records;
  const byId = new Map(records.map((r) => [r.id, r]));
  return records.map((r) => {
    const answered = r.replyTo && byId.get(r.replyTo.id);
    return answered ? { ...r, replyTo: replyToOf(answered) } : r;
  });
}

function replyView(reply: ChatReplyTo | null | undefined, viewerId: string): ChatMessageData["replyTo"] {
  return reply ? { id: reply.id, name: reply.authorId === viewerId ? "You" : reply.authorName, text: reply.text, deleted: reply.deleted } : null;
}

export function toViewMessage(record: ChatMessageRecord, viewerId: string): ViewMessage {
  const own = record.author?.id === viewerId;
  const deleted = record.deletedAt !== null;
  let status: ChatMessageStatus | undefined;
  if (own && !deleted) status = record.seenCount ? "seen" : "sent";
  const data: ChatMessageData = {
    id: record.id,
    kind: record.kind,
    author: record.author ?? undefined,
    text: deleted ? DELETED_TEXT : mediaText(record),
    createdAt: record.createdAt,
    editedAt: deleted ? null : record.editedAt,
    mentions: [
      ...record.mentions,
      ...(record.mentionsEveryone ? [{ id: "everyone", handle: "everyone", name: "Everyone" }] : []),
    ],
    reactions: record.reactions,
    replyCount: record.replyCount,
    lastReplyAt: record.lastReplyAt,
    attachments: record.attachments,
    status,
    seenCount: record.seenCount ?? undefined,
    pinned: record.pinned,
    replyTo: deleted ? null : replyView(record.replyTo, viewerId),
  };
  return { data, record, deleted, clutter: record.clutter, own };
}

export function pendingToView(
  pending: PendingMessage,
  author: NonNullable<ChatMessageData["author"]>,
): ViewMessage {
  return {
    data: {
      id: pending.clientId,
      author,
      text: pending.clip ? `Clip: ${pending.clip.title}` : pending.gif || pending.poll ? "" : pending.text,
      createdAt: pending.createdAt,
      attachments: pending.attachments,
      status: pending.status,
      replyTo: replyView(pending.replyTo, author.id),
    },
    pending,
    deleted: false,
    clutter: false,
    own: true,
  };
}

export type TimelineEntry =
  | { type: "day"; key: string; date: string }
  | { type: "new"; key: string }
  | { type: "clutter"; key: string; count: number; expanded: boolean }
  | { type: "message"; key: string; message: ViewMessage; grouped: boolean };

export interface TimelineOptions {
  viewerId: string;
  /** Messages from others after this get the "New messages" line. */
  lastReadAt?: string | null;
  /** Hide clutter behind a line. */
  clearClutter?: boolean;
  /** Keys of clutter lines the viewer opened. */
  expanded?: ReadonlySet<string>;
  /** Groups follow-on messages; injected so the rule stays the UI package's. */
  group: (prev: ChatMessageData | undefined, next: ChatMessageData) => boolean;
}

/**
 * Lays out the log: day lines, the "New messages" line, grouped messages and,
 * with Clear clutter on, one line for each run of hidden messages.
 */
export function buildTimeline(messages: ViewMessage[], options: TimelineOptions): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  let day = "";
  let prev: ChatMessageData | undefined;
  let newPlaced = false;
  let run: ViewMessage[] = [];

  const flushRun = () => {
    if (run.length === 0) return;
    const key = `clutter-${run[0]?.data.id}`;
    const expanded = options.expanded?.has(key) ?? false;
    out.push({ type: "clutter", key, count: run.length, expanded });
    if (expanded) {
      for (const m of run) {
        out.push({ type: "message", key: m.data.id, message: m, grouped: false });
      }
    }
    run = [];
    prev = undefined;
  };

  for (const message of messages) {
    // A deleted message just disappears, as in Slack. One with replies stays as a line, so its thread still has a root.
    if (message.deleted && !(message.data.replyCount ?? 0)) continue;
    const d = displayDayKey(message.data.createdAt);
    if (d !== day) {
      flushRun();
      day = d;
      out.push({ type: "day", key: `day-${d}`, date: message.data.createdAt });
      prev = undefined;
    }
    const isNew =
      !newPlaced &&
      Boolean(options.lastReadAt) &&
      !message.own &&
      message.data.kind !== "system" &&
      message.data.createdAt > (options.lastReadAt as string);
    if (isNew) {
      flushRun();
      newPlaced = true;
      out.push({ type: "new", key: "new-messages" });
      prev = undefined;
    }
    if (options.clearClutter && message.clutter) {
      run.push(message);
      continue;
    }
    flushRun();
    const grouped = !message.deleted && options.group(prev, message.data);
    out.push({ type: "message", key: message.data.id, message, grouped });
    prev = message.deleted ? undefined : message.data;
  }
  flushRun();
  return out;
}

/** "3 messages hidden". */
export function clutterLabel(count: number): string {
  return `${count} ${count === 1 ? "message" : "messages"} hidden`;
}

/** Splits text around case-insensitive matches of `query`, for highlighting search hits. */
export function splitHighlight(text: string, query: string): { text: string; match: boolean }[] {
  const q = query.trim();
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + needle.length)) {
    if (at > from) parts.push({ text: text.slice(from, at), match: false });
    parts.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return parts;
}

/** Adds or replaces records by id, keeping time order. */
export function mergeRecords(list: ChatMessageRecord[], incoming: ChatMessageRecord[]): ChatMessageRecord[] {
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** `/chat/?c=...&t=...&m=...`: conversation, open thread, message to jump to. */
export function chatHref(channelId: string | null, extra: { thread?: string | null; message?: string | null } = {}): string {
  const params = new URLSearchParams();
  if (channelId) params.set("c", channelId);
  if (extra.thread) params.set("t", extra.thread);
  if (extra.message) params.set("m", extra.message);
  const query = params.toString();
  return query ? `/chat/?${query}` : "/chat/";
}

/**
 * Channel names: lowercase letters, numbers and dashes, 2 to 40 characters.
 * Mirrors the API's rule so the form can say so on blur; the API checks again.
 */
export function channelNameProblem(name: string): string | undefined {
  const value = name.trim();
  if (!value) return "Enter a name, for example lab-hiring.";
  if (value.length < 2) return "Use at least 2 characters.";
  if (value.length > 40) return "Use 40 characters or fewer.";
  if (!/^[a-z0-9][a-z0-9-]*$/.test(value)) return "Use lowercase letters, numbers and dashes only, for example lab-hiring.";
  return undefined;
}

/** Applies a change to one channel wherever it sits in the list (after reading it, muting it). */
export function patchChannel<T extends Pick<ChannelGroups, "projects" | "company" | "private" | "direct">>(
  groups: T,
  update: Partial<ChannelSummary> & { id: string },
): T {
  const patch = (list: ChannelSummary[]) => list.map((c) => (c.id === update.id ? { ...c, ...update } : c));
  return {
    ...groups,
    projects: patch(groups.projects),
    company: patch(groups.company),
    private: patch(groups.private),
    direct: patch(groups.direct),
  };
}
