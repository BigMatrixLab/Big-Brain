import type { EntityId, Page, PersonRef } from "./core";

// Types for the chat module (Slack-style channels, DMs and threads).
// Messages live in one Durable Object per conversation (decision 0006);
// these are the shapes the API returns for both the HTTP and WebSocket paths.

/** Project channel, company channel (public), private channel, or direct message. */
export type ChannelKind = "project" | "company" | "private" | "dm";

export type ChatPresence = "online" | "away" | "offline";

/** A person as chat shows them: role colour for the name, and presence. */
export interface ChatPerson extends PersonRef {
  /** The text after "@" that mentions them: their first name ("Nadia"). */
  handle: string;
  presence: ChatPresence;
}

/** One row in the channel list. */
/** How many urgent messages one person may send a day. */
export const URGENT_PER_DAY = 5;

export type ChatNotifyLevel = "all" | "mentions" | "nothing";

export interface ChannelSummary {
  id: string;
  kind: ChannelKind;
  /** "scriptor", "general"; for a DM, the other people's names ("Farhan Mahmud, Imran Hossain"). */
  name: string;
  topic: string | null;
  /** Project channels: the project. */
  projectId: string | null;
  entityId: EntityId | null;
  /** DMs: the other people in the conversation. */
  people: ChatPerson[];
  memberCount: number;
  /** Messages from others since the viewer last read the channel. */
  unreadCount: number;
  /** An unread message mentions the viewer or @everyone. */
  mentioned: boolean;
  /** No push or badge for this conversation. Unread still shows, muted. */
  muted: boolean;
  /** Which messages notify the viewer here. "nothing" is the same as muted. */
  notifyLevel: ChatNotifyLevel;
  /** Channels are archived, never deleted. Read only. */
  archived: boolean;
  /**
   * The viewer may archive or restore it: Superadmins, for company and private
   * channels they can read. Project channels follow their project; DMs never archive.
   */
  canArchive: boolean;
  /** Superadmins delete company and private channels (gone for everyone). Project channels go with their project; DMs never. */
  canDelete: boolean;
  /** The viewer may post here. */
  canPost: boolean;
  /** Why not, when `canPost` is false: "Only Admins and Superadmins post in #announcements". */
  postRestriction: string | null;
  lastMessageAt: string | null;
  /** The sidebar category it sits in (an id from categories). Null for a DM. */
  categoryId: string | null;
  /** Order inside the category. */
  position: number;
}

/** The channel list, grouped the way the sidebar shows it. */
export interface ChannelGroups {
  projects: ChannelSummary[];
  company: ChannelSummary[];
  private: ChannelSummary[];
  direct: ChannelSummary[];
  /** Admins and Superadmins create channels; everyone can start a DM. */
  canCreateChannel: boolean;
  /** The sidebar's categories in order (text and voice channels share them). The sidebar hides empty ones. */
  categories: ChatCategory[];
  /** Admins and Superadmins add, rename, reorder and delete categories and move channels between them. */
  canManageCategories: boolean;
}

/** "custom": made by an Admin. The rest are automatic: Information (read-only channels), a project, Channels (everyone), Company, Lab, Voice channels. */
export type ChatCategoryKind = "custom" | "information" | "project" | "channels" | "company" | "lab" | "voice";

/** A Chat sidebar category, Discord style. */
export interface ChatCategory {
  id: string;
  kind: ChatCategoryKind;
  name: string;
  /** Project categories: the project. */
  projectId: string | null;
  position: number;
}

/** PUT /v1/chat/categories/:id/channels: every channel the category should hold, in order. */
export interface ChatCategoryPlacement {
  text: string[];
  voice: string[];
}

/** The open conversation: the summary plus members and the viewer's own settings. */
export interface ChannelDetail extends ChannelSummary {
  members: ChatPerson[];
  pinnedCount: number;
  /** When the viewer last read it. Messages from others after this get the "New messages" line. */
  lastReadAt: string | null;
  /** The viewer's Clear clutter toggle for this conversation. Off by default. */
  clearClutter: boolean;
  /** How far each other member has read. Someone who never opened it is left out. */
  reads: ChatReadPosition[];
}

/** One person has read everything they can see up to this time. */
export interface ChatReadPosition {
  personId: string;
  at: string;
}

export interface ChatReactionSummary {
  emoji: string;
  count: number;
  /** The viewer reacted with this emoji. */
  mine: boolean;
  /** Who else reacted, for the tooltip. */
  names: string[];
}

export interface ChatAttachment {
  /** The stored file's id too: pass it to `files.url` for a download link. */
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  /** Pixel size of an image, measured by the sender's browser. Absent on older messages and non-images. */
  width?: number;
  height?: number;
}

/** GIFs, stickers and sound effects. A sound plays only when someone taps it. */
export interface ChatMedia {
  kind: "gif" | "sticker" | "sound" | "clip" | "poll";
  title: string;
  /** Clips only: which clip and how long it plays. */
  clipId?: string;
  durationMs?: number;
  /** Clips only: the clip was deleted after it was sent. */
  removed?: boolean;
  /** Polls only: the question, the options with their counts, and when it closes. */
  poll?: ChatPollView;
  /** GIFs only: the picture to show, a small preview to load first, and its size in pixels. */
  url?: string;
  previewUrl?: string;
  width?: number;
  height?: number;
}

/** A poll as one viewer sees it. Counts come from the votes; `mine` is the viewer's own choices. */
export interface ChatPollView {
  question: string;
  options: { text: string; votes: number; mine: boolean }[];
  /** People may pick more than one option. */
  multiple: boolean;
  /** When a timed poll closes (ISO, UTC). Null: it stays open until its author ends it. */
  closesAt: string | null;
  /** Set when the author ended it early. */
  closedAt: string | null;
  /** Closed by time or by the author. Voting is refused once closed. */
  closed: boolean;
  /** People who voted, not votes: a multiple-choice voter counts once. */
  totalVoters: number;
}

/** What a person fills in to make a poll. */
export interface SendPollInput {
  question: string;
  /** 2 to 10 options. */
  options: string[];
  multiple: boolean;
  /** Minutes until it closes, or null for a poll that stays open. */
  durationMinutes: number | null;
}

/** The GIF library's app key, for signed-in people: their browser calls the library itself (decision 0025). */
export interface GifKey {
  key: string;
}

/** One result from the GIF library (KLIPY). */
export interface GifResult {
  id: string;
  title: string;
  /** The picture sent in the message. */
  url: string;
  /** A small version for the picker grid. */
  previewUrl: string;
  width: number;
  height: number;
}

/** A link's title and description, read by the server so the browser never contacts the other site. */
export interface ChatLinkPreview {
  url: string;
  title: string;
  description: string | null;
  siteName: string | null;
}

export interface GifPage {
  items: GifResult[];
  /** Null when there are no more. */
  nextPage: number | null;
}

/** A GIF picked from the library. Only the GIF library's own addresses are accepted. */
export interface SendGifInput {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
  width: number;
  height: number;
}

export interface ChatMention {
  id: string;
  handle: string;
  name: string;
}

/** "activity": something a person did in the channel's project (a card made or changed, a file, a meeting, a note). */
export type ChatSystemEvent = "joined" | "left" | "renamed" | "created" | "archived" | "restored" | "call" | "activity";

/** What a reply shows of the message it answers, as this viewer may see it. */
export interface ChatReplyTo {
  id: string;
  /** Null for the Big-Matrix Ops bot. */
  authorId: string | null;
  authorName: string;
  /** One plain line, or what it was: "Photo", "GIF". Empty when deleted. */
  text: string;
  deleted: boolean;
}

export interface ChatMessageRecord {
  id: string;
  channelId: string;
  /** Set on thread replies. */
  threadRootId: string | null;
  /** Thread replies also posted to the channel ("Also send to #channel"). */
  alsoInChannel: boolean;
  /** The message this one answers, in the channel itself. Not a thread: both stay in the channel. */
  replyTo: ChatReplyTo | null;
  /** "system" is a join, leave or rename line. */
  kind: "message" | "system";
  systemEvent: ChatSystemEvent | null;
  /** The person (or the Big-Matrix Ops bot) who wrote it. Null for system lines. */
  author: ChatPerson | null;
  /** Posted by an integration (reminders, card updates), not a person. */
  bot: boolean;
  /** Empty when deleted. */
  text: string;
  mentions: ChatMention[];
  /** Mentions everyone in the channel. */
  mentionsEveryone: boolean;
  attachments: ChatAttachment[];
  media: ChatMedia | null;
  reactions: ChatReactionSummary[];
  replyCount: number;
  lastReplyAt: string | null;
  pinned: boolean;
  /** Clear clutter hides it: join and leave lines, bot posts, GIFs, stickers, sound effects and emoji-only messages. */
  clutter: boolean;
  createdAt: string;
  editedAt: string | null;
  /** Soft-deleted: kept in history, shown as "Message deleted". */
  deletedAt: string | null;
  /** Secret message: the ids of everyone who can see it (the sender included). Null when everyone can. */
  secretTo: string[] | null;
  /** Marked urgent by its author: it reached everyone who can see it, whatever their notification settings. */
  urgent: boolean;
}

export type ChatMessagePage = Page<ChatMessageRecord>;

export interface ChatThread {
  root: ChatMessageRecord;
  replies: ChatMessageRecord[];
  /** How far each other person has read this thread. Reading the channel does not count. */
  reads: ChatReadPosition[];
  channel: Pick<ChannelSummary, "id" | "kind" | "name" | "canPost" | "postRestriction" | "archived">;
}

/** Which part of the channel Files tab to list. */
export type ChatFileKind = "images" | "documents" | "links";

/** One page of the Files tab: the messages that carry the kind, newest first. `nextBefore` is null on the last page. */
export interface ChatFilesPage {
  items: ChatMessageRecord[];
  nextBefore: string | null;
}

export interface ChatSearchHit {
  message: ChatMessageRecord;
  channel: Pick<ChannelSummary, "id" | "kind" | "name">;
}

export interface ChatSearchInput {
  q: string;
  /** Limit to one conversation. Without it, every conversation the viewer may read. */
  channelId?: string;
}

export interface ChatAttachmentInput {
  name: string;
  sizeBytes: number;
  mimeType: string;
  /** Pixel size of an image (positive integers), so the message can reserve space before it loads. */
  width?: number;
  height?: number;
  /** The file itself. Uploaded by the client after the message is sent, never sent in JSON. */
  file?: Blob;
}

export interface SendMessageInput {
  text: string;
  attachments?: ChatAttachmentInput[];
  /** Reply in this thread. */
  threadRootId?: string;
  /** A thread reply that also shows in the channel. */
  alsoInChannel?: boolean;
  /** Answer this message in the channel, quoting it. Not together with `threadRootId`. */
  replyToId?: string;
  /** Client id, so a retried send is not posted twice. */
  clientId?: string;
  /** Send a clip from the library. The text can be empty. */
  clipId?: string;
  /** Send a GIF from the GIF library. The text can be empty. */
  gif?: SendGifInput;
  /** Start a poll. The text can be empty. */
  poll?: SendPollInput;
  /** Secret message: only these people (and you) can see it. Not for direct messages. */
  secretTo?: string[];
  /** Notify everyone who can see it, whatever their notification level. Five a day each. */
  urgent?: boolean;
}

export interface CreateChannelInput {
  /** Lowercase, numbers and dashes: "lab-hiring". */
  name: string;
  topic?: string;
  private: boolean;
  memberIds: string[];
}

/** Live events for one conversation (WebSocket on the real API). */
export type ChatEvent =
  | { type: "message"; message: ChatMessageRecord }
  | { type: "message_updated"; message: ChatMessageRecord }
  | { type: "typing"; person: ChatPerson; typing: boolean }
  /** Someone read up to `at`: the channel, or one thread when `threadRootId` is set. */
  | { type: "read"; personId: string; at: string; threadRootId: string | null }
  /** From the client itself: the live connection is back after a drop, so load what was missed. */
  | { type: "reconnected" };

/** A message the viewer saved. The excerpt is empty when the message was deleted after it was saved. */
export interface ChatSavedMessage {
  messageId: string;
  channelId: string;
  /** Channel name, or "Direct message". */
  channelName: string;
  authorName: string;
  /** First 200 characters of the text, or "Attachment" when there was none. Empty means deleted. */
  excerpt: string;
  savedAt: string;
}

/** A reminder the viewer set, still to come. */
export interface ChatReminder {
  id: string;
  /** Set when it is about a message. */
  channelId: string | null;
  messageId: string | null;
  note: string;
  excerpt: string;
  remindAt: string;
}

/** A message the viewer scheduled, still to be sent. */
export interface ChatScheduledMessage {
  id: string;
  channelId: string;
  channelName: string;
  text: string;
  sendAt: string;
}

/** Most scheduled messages a person can have waiting. */
export const SCHEDULED_MAX_OPEN = 20;

/** A card named in a message ("SCR-42"), shown as a chip. Only for people who can open the card's project. */
export interface ChatCardLink {
  reference: string;
  title: string;
  projectId: string;
  projectName: string;
  listName: string;
  /** The card sits in a Done list. */
  done: boolean;
}

/** Most references looked up in one request. */
export const CARD_LOOKUP_MAX = 20;

/** A group of people mentioned as `@handle`. */
export interface ChatUserGroup {
  id: string;
  name: string;
  /** Lowercase, after the "@". */
  handle: string;
  memberIds: string[];
  createdBy: string;
}

export const USER_GROUP_MAX_MEMBERS = 200;
