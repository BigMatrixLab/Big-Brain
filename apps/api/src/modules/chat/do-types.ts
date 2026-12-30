import type { ChatAttachment, ChatClipMedia, ChatMedia, ChatMessageRecord, ChatReadPosition, ChatSystemEvent } from "@big-brain/types";

/*
 * What the Worker and a conversation's Durable Object say to each other.
 * The Worker has already checked the session and access in D1; the Durable Object
 * trusts `viewerId` (never the browser) and answers with records rendered for that viewer.
 */

export interface DoBase {
  conversationId: string;
  /** Verified by the Worker from the session. */
  viewerId: string;
  /** Origin of the API, for avatar URLs. */
  origin: string;
  /** SEED_DEMO: fill an empty conversation with the demo history, and use the demo presence. */
  demo: boolean;
}

export type DoOp =
  | { op: "messages"; before?: string }
  | { op: "send"; text: string; attachments: ChatAttachment[]; media?: ChatClipMedia | ChatMedia; threadRootId?: string; replyToId?: string; alsoInChannel?: boolean; clientId?: string; audience?: string[]; urgent?: boolean }
  | { op: "system"; event: ChatSystemEvent; text: string }
  /**
   * A project activity line: "Farhan Mahmud updated SCR-42 Fix login: set the due date to 20 Nov 2026". With `mergeKey`,
   * a new detail joins the line that key made last, when that line is the newest in the channel and under 5 minutes old.
   */
  | { op: "activity"; head: string; detail?: string; mergeKey?: string }
  | { op: "edit"; messageId: string; text: string }
  | { op: "delete"; messageId: string }
  | { op: "restore"; messageId: string }
  | { op: "react"; messageId: string; emoji: string }
  | { op: "vote"; messageId: string; options: number[] }
  | { op: "closePoll"; messageId: string }
  | { op: "pin"; messageId: string; pinned: boolean }
  | { op: "thread"; messageId: string }
  | { op: "pins" }
  | { op: "search"; q: string; filter?: DoSearchFilter }
  | { op: "latest" }
  /** The viewer, who had read up to `before`, read the channel up to `at`: tell everyone who has it open. */
  | { op: "seen"; at: number; before: number }
  /** The viewer read this thread. Kept here, beside the replies, and told to everyone who has the conversation open. */
  | { op: "seenThread"; messageId: string }
  | { op: "unreadFrom"; messageId: string }
  | { op: "get"; messageId: string };

/** Search narrowing done in SQL inside the conversation. All parts are optional and combine with AND. */
export interface DoSearchFilter {
  authorIds?: string[];
  has?: ("file" | "image" | "document" | "link" | "poll" | "gif" | "clip" | "pinned")[];
  urgent?: boolean;
  afterMs?: number;
  beforeMs?: number;
}

export type DoRequest = DoBase & DoOp;

/** What the Worker needs to know about a write, to fix unread counts and notify people. */
export interface WriteMeta {
  createdAt: number;
  /** Shows in the channel list (a root message, or a thread reply sent also to the channel). */
  inChannel: boolean;
  /** False when a repeated clientId returned the first message. */
  created: boolean;
  text: string;
  mentionIds: string[];
  mentionsEveryone: boolean;
  /** Thread replies: the root's author and everyone who already replied. */
  threadParticipantIds: string[];
  /** The author of the message this one answers in the channel. */
  replyToAuthorId: string | null;
  /** Secret message: only these people see it, so only they are counted and notified. Null for everyone. */
  audienceIds: string[] | null;
  /** The author marked it urgent: notify everyone who can see it, whatever their notification level. */
  urgent: boolean;
}

export interface DoWriteResult {
  record: ChatMessageRecord;
  meta: WriteMeta;
}

export interface DoPageResult {
  items: ChatMessageRecord[];
  nextCursor: string | null;
}

export interface DoThreadResult {
  root: ChatMessageRecord;
  replies: ChatMessageRecord[];
  reads: ChatReadPosition[];
}

export interface DoSearchHit {
  message: ChatMessageRecord;
}

/** Where "Mark as unread" puts the read position: just before the message, with the messages from others after it counted. */
export interface DoUnreadFromResult {
  createdAt: number;
  /** The visible channel message just before it, or null when it is the first. */
  previousId: string | null;
  count: number;
}

export interface DoLatestResult {
  id: string | null;
  createdAt: number | null;
  pinnedCount: number;
}
