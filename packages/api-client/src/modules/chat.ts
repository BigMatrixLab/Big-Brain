import type {
  ChatCardLink,
  ChatReminder,
  ChatUserGroup,
  ChatScheduledMessage,
  ChatNotifyLevel,
  Page,
  ChannelDetail,
  ChannelGroups,
  ChatCategory,
  ChatCategoryPlacement,
  ChannelKind,
  ChannelSummary,
  ChatAttachment,
  ChatEvent,
  ChatMedia,
  ChatMessagePage,
  ChatMessageRecord,
  ChatReplyTo,
  ChatSavedMessage,
  ChatPerson,
  ChatPresence,
  ChatFileKind,
  ChatLinkPreview,
  ChatFilesPage,
  ChatSearchHit,
  ChatSearchInput,
  ChatSystemEvent,
  ChatThread,
  CreateChannelInput,
  EntityId,
  Level,
  Person,
  GifPage,
  SendMessageInput,
} from "@big-brain/types";
import { ApiError } from "../errors";
import { qs, type Http } from "../http";
import { rememberBlob } from "../mock/blobs";
import { httpGifs, mockGifs, type GifOptions } from "./chat-gifs";
import { clipMediaFor, refreshClipMedia } from "./clips-mock";
import { FIXTURE_NOW, hoursFromNow, people, projectSeeds } from "../mock/fixtures";
import { mockCardLinks } from "./projects";
import { getMockSettings } from "../mock/scenario";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, viewer } from "../mock/transport";
import { recordAudit } from "./audit";
import { checkVote, isPollClosed, newPoll, parseChatSearch, replyExcerpt, textChannelCategory, viewPoll } from "@big-brain/shared";
import { mockCategoriesFor, mockCategoryMethods, mockTextCategory, resetMockChatCategories } from "./chat-categories-mock";

/*
 * Chat: channels, DMs, threads, reactions, pins, search and live events.
 * On the real API each conversation is a Durable Object (decision 0006) and
 * `subscribe` is its WebSocket. Access rules, here and on the server:
 *  - project channels: project members, plus Admins and Superadmins
 *  - company channels: everyone; #announcements only Admins and Superadmins post
 *  - private channels and DMs: their members only. Superadmins get no special
 *    access in the app; they use the audited export (decision 0002).
 */

export interface ChatApi {
  /** Unread messages across the signed-in person's channels and DMs, for the nav badge. Muted ones do not count. */
  unreadCount(): Promise<number>;
  /** The channel list, grouped, with the sidebar's categories. */
  channels(): Promise<ChannelGroups>;
  /** Admins and Superadmins: a new sidebar category, placed last. */
  createCategory(name: string): Promise<ChatCategory>;
  /** Custom categories only. */
  renameCategory(categoryId: string, name: string): Promise<ChatCategory>;
  /** Custom categories only. Its channels go back to their own categories. */
  deleteCategory(categoryId: string): Promise<void>;
  /** Every category id, in the new order. */
  orderCategories(ids: string[]): Promise<void>;
  /** What a category holds, in order. A channel put back in its own category follows its project or entity again. */
  placeInCategory(categoryId: string, placement: ChatCategoryPlacement): Promise<void>;
  /** One conversation with its members and the viewer's settings. */
  channel(channelId: string): Promise<ChannelDetail>;
  /** Newest messages first page; pass the page's `nextCursor` as `before` for older ones. Items are oldest first. */
  messages(channelId: string, options?: { before?: string }): Promise<ChatMessagePage>;
  send(channelId: string, input: SendMessageInput): Promise<ChatMessageRecord>;
  /** The GIF library: trending with no `q`, else a search. Fails with `details.notConfigured` when the server has no key. */
  gifs(options?: GifOptions): Promise<GifPage>;
  /** Your own messages only. */
  edit(messageId: string, text: string): Promise<ChatMessageRecord>;
  /** Soft delete of your own message. It shows as "Message deleted" and stays in history. */
  delete(messageId: string): Promise<ChatMessageRecord>;
  /** Undo of `delete`. */
  restore(messageId: string): Promise<ChatMessageRecord>;
  /** Adds the viewer's reaction, or removes it when it is already there. */
  react(messageId: string, emoji: string): Promise<ChatMessageRecord>;
  /** Your picks on a poll (option positions). An empty list takes your vote back. Closed polls refuse. */
  vote(messageId: string, options: number[]): Promise<ChatMessageRecord>;
  /** Ends a poll before its time. Only the person who started it. */
  closePoll(messageId: string): Promise<ChatMessageRecord>;
  thread(rootId: string): Promise<ChatThread>;
  markRead(channelId: string): Promise<void>;
  /** The viewer read this thread to its end: their avatar moves to its last reply for everyone else. */
  markThreadRead(rootId: string): Promise<void>;
  /** Saves or unsaves a message for the signed-in person (the star in the message menu). */
  setSaved(messageId: string, saved: boolean): Promise<void>;
  /** The ids of the messages the person saved, newest first, so menus can show the right label. */
  savedIds(): Promise<string[]>;
  /** The Saved list, newest first. */
  saved(before?: string): Promise<Page<ChatSavedMessage>>;
  /** "Remind me" about a message, or about a note. The time must be at least a minute ahead and within a year. */
  createReminder(input: { messageId?: string; note?: string; remindAt: string }): Promise<ChatReminder>;
  /** The signed-in person's reminders that have not gone off yet, soonest first. */
  reminders(): Promise<ChatReminder[]>;
  cancelReminder(id: string): Promise<void>;
  /** Writes a text message now and posts it at `sendAt` (at least a minute ahead, within a year). Only its author sees it until then. */
  schedule(channelId: string, input: { text: string; sendAt: string }): Promise<ChatScheduledMessage>;
  /** The signed-in person's scheduled messages that have not been sent, soonest first. */
  scheduled(): Promise<ChatScheduledMessage[]>;
  cancelScheduled(id: string): Promise<void>;
  /** Title and place of the cards named by these references ("SCR-42"), for the ones the person may open. Up to 20. */
  cardLinks(refs: string[]): Promise<ChatCardLink[]>;
  /** Title and description of a web link, read by the server. Null when the link has no preview, is not allowed, or previews are off. */
  linkPreview(url: string): Promise<ChatLinkPreview | null>;
  /** User groups ("@leads"): everyone signed in may list, create, change and delete them. */
  groups(): Promise<ChatUserGroup[]>;
  createGroup(input: { name: string; handle: string; memberIds: string[] }): Promise<ChatUserGroup>;
  updateGroup(id: string, input: { name?: string; memberIds?: string[] }): Promise<ChatUserGroup>;
  deleteGroup(id: string): Promise<void>;
  /** "Mark as unread": the channel shows unread again from this message. Returns how many messages that makes unread. */
  markUnread(messageId: string): Promise<{ unreadCount: number }>;
  search(input: ChatSearchInput): Promise<ChatSearchHit[]>;
  /** Tells the server a member saved this conversation from their browser, so it is in the audit log. */
  auditExport(channelId: string, input: { format: "text" | "csv" | "json"; count: number }): Promise<void>;
  /** The channel Files tab: messages carrying images, documents or links, newest first, 50 a page. */
  files(channelId: string, kind: ChatFileKind, before?: string): Promise<ChatFilesPage>;
  /** Admins and Superadmins only. */
  createChannel(input: CreateChannelInput): Promise<ChannelSummary>;
  /** Opens the DM with these people, creating it when it does not exist yet. */
  startDm(personIds: string[]): Promise<ChannelSummary>;
  mute(channelId: string, muted: boolean): Promise<ChannelSummary>;
  /** Chooses which messages notify the signed-in person in this conversation. "nothing" is the same as muting it. */
  setNotifyLevel(channelId: string, level: ChatNotifyLevel): Promise<ChannelSummary>;
  /**
   * Superadmins only: archives (read-only, kept and findable) or restores a
   * company or private channel. Project channels follow their project; DMs never archive.
   */
  setArchived(channelId: string, archived: boolean): Promise<ChannelSummary>;
  /** Superadmins: deletes a company or private channel for everyone. Project channels go with their project; DMs never. */
  deleteChannel(channelId: string): Promise<void>;
  pin(messageId: string, pinned: boolean): Promise<ChatMessageRecord>;
  pinned(channelId: string): Promise<ChatMessageRecord[]>;
  /** The viewer's Clear clutter toggle for this conversation. */
  clearClutter(channelId: string, on: boolean): Promise<{ clearClutter: boolean }>;
  /** People the viewer can start a DM with. */
  people(): Promise<ChatPerson[]>;
  /** Live events for one conversation. Returns the unsubscribe function. */
  subscribe(channelId: string, onEvent: (event: ChatEvent) => void): () => void;
}

// ---------- Pure helpers (shared by the mock and tests) ----------

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "md", "prof", "engr"]);

/** The mention handle for a person: their first name without a title. "Dr Monir Uddin" -> "Monir". */
export function handleFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.find((w) => !HONORIFICS.has(w.replace(/\.$/, "").toLowerCase())) ?? words[0] ?? "";
}

/** Finds "@Handle" mentions of the given people, and "@everyone". */
export function parseMentions(
  text: string,
  candidates: { id: string; name: string }[],
  groups: { handle: string; memberIds: string[] }[] = [],
): { ids: string[]; everyone: boolean } {
  const ids = new Set<string>();
  let everyone = false;
  for (const match of text.matchAll(/(?:^|[^\p{L}\p{N}_])@([\p{L}\p{N}_.-]+)/gu)) {
    const handle = (match[1] ?? "").replace(/[.-]+$/, "").toLowerCase();
    if (handle === "everyone") everyone = true;
    const person = candidates.find((p) => handleFor(p.name).toLowerCase() === handle);
    if (person) ids.add(person.id);
    for (const id of groups.find((gr) => gr.handle === handle)?.memberIds ?? []) ids.add(id);
  }
  return { ids: [...ids], everyone };
}

/** True for a message made only of emoji ("👍", "☕ ☕"). Digits and letters do not count. */
export function isEmojiOnly(text: string): boolean {
  const stripped = text.replace(/[\s‍️\u{1F3FB}-\u{1F3FF}]/gu, "");
  if (!stripped) return false;
  return /^\p{Extended_Pictographic}+$/u.test(stripped);
}

/** Channel names: lowercase letters, numbers and dashes, 2 to 40 characters. */
export function channelNameProblem(name: string): string | null {
  if (name.length < 2) return "Use at least 2 characters.";
  if (name.length > 40) return "Use 40 characters or fewer.";
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return "Use lowercase letters, numbers and dashes only, for example lab-hiring.";
  return null;
}

// ---------- Mock state ----------

export interface StoredChannel {
  id: string;
  kind: ChannelKind;
  name: string;
  topic: string | null;
  projectId: string | null;
  entityId: EntityId | null;
  /** Null: everyone (company channels) or the project's members (project channels). */
  memberIds: string[] | null;
  archived: boolean;
  /** Lowest level that may post. */
  postLevel: Level;
  createdAt: string;
}

interface StoredMessage {
  id: string;
  channelId: string;
  threadRootId: string | null;
  alsoInChannel: boolean;
  kind: "message" | "system";
  systemEvent: ChatSystemEvent | null;
  authorId: string | null;
  text: string;
  attachments: ChatAttachment[];
  media: ChatMedia | null;
  /** emoji -> person ids, in the order they reacted. */
  reactions: { emoji: string; personIds: string[] }[];
  pinned: boolean;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  clientId?: string;
  /** Poll votes: person id to the option positions they picked. */
  votes?: Record<string, number[]>;
  /** Secret message: who can see it (the sender included). */
  secretTo?: string[];
  /** Marked urgent by its author. */
  urgent?: boolean;
  /** The message this one answers in the channel. */
  replyToId?: string;
}

interface ChatState {
  channels: StoredChannel[];
  messages: StoredMessage[];
  /** `${viewerId}:${channelId}` -> ISO time last read. Missing: read up to FIXTURE_NOW. */
  lastRead: Map<string, string>;
  /** How far the others see a person has read, by person and conversation or thread root. Marking as unread leaves it. */
  seen: Map<string, string>;
  muted: Set<string>;
  /** `${viewerId}:${channelId}` -> "all" for people who asked to hear about every message. Mentions only is the default. */
  /** Conversations where the person chose mentions only. The default is every message. */
  notifyMentions: Set<string>;
  clutter: Set<string>;
  /** Conversations where the simulated reply already arrived, per viewer. */
  simulated: Set<string>;
}

export const BOT_ID = "bot_bigbrain";
export const BOT: ChatPerson = {
  id: BOT_ID,
  name: "Big-Matrix Ops",
  role: { id: "role_bot", name: "Bot", color: "#64748b", defaultLevel: "member" },
  handle: "bigbrain",
  presence: "online",
};

export const PRESENCE: Record<string, ChatPresence> = {
  usr_farhan: "online",
  usr_misbah: "online",
  usr_nadia: "online",
  usr_rafi: "online",
  usr_ayesha: "online",
  usr_tanvir: "online",
  usr_monir: "away",
  usr_karim: "away",
  usr_tahmina: "away",
  usr_sadia: "away",
};

const PAGE_SIZE = 20;

function key(viewerId: string, channelId: string): string {
  return `${viewerId}:${channelId}`;
}

function chatPerson(p: Person): ChatPerson {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    avatarUrl: p.avatarUrl,
    handle: handleFor(p.name),
    presence: PRESENCE[p.id] ?? "offline",
  };
}

function personById(id: string): Person | undefined {
  return people.find((p) => p.id === id);
}

const activePeople = () => people.filter((p) => p.status === "active");

// --- Seed ---

export interface SeedExtra {
  reactions?: Record<string, string[]>;
  replies?: [authorId: string, hours: number, text: string][];
  attachments?: Omit<ChatAttachment, "id">[];
  media?: ChatMedia;
  pinned?: boolean;
  system?: ChatSystemEvent;
  edited?: boolean;
}

export type SeedRow = [authorId: string | null, hours: number, text: string, extra?: SeedExtra];

export const CHANNEL_SEEDS: Omit<StoredChannel, "createdAt">[] = [
  ...projectSeeds.map((p) => ({
    id: p.channelId,
    kind: "project" as const,
    name: p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    topic: {
      prj_scriptor: "Handwriting to text for court records. Sprint 14 ends Thu 26 Nov.",
      prj_ledger: "Offline-first bookkeeping app for small shops.",
      prj_monsoon: "Rain and river sensors at the Sylhet field sites.",
      prj_bangla_nlp: "Bangla text corpus, tokenizer and the BLP workshop paper.",
      prj_website: "Company website refresh. Finished and archived.",
    }[p.id],
    projectId: p.id,
    entityId: p.entityId,
    memberIds: null,
    archived: "archived" in p && p.archived === true,
    postLevel: "member" as const,
  })),
  { id: "ch_general", kind: "company", name: "general", topic: "Company-wide news and questions, for Company and Lab.", projectId: null, entityId: null, memberIds: null, archived: false, postLevel: "member" },
  { id: "ch_announcements", kind: "company", name: "announcements", topic: "Official notices from management.", projectId: null, entityId: null, memberIds: null, archived: false, postLevel: "admin" },
  { id: "ch_lab_general", kind: "company", name: "lab-general", topic: "Everything at the Lab that is not a project.", projectId: null, entityId: "lab", memberIds: null, archived: false, postLevel: "member" },
  { id: "ch_random", kind: "company", name: "random", topic: "Tea, lunch, cricket and everything else.", projectId: null, entityId: null, memberIds: null, archived: false, postLevel: "member" },
  { id: "ch_leads", kind: "private", name: "leads", topic: "Leads sync, hiring and planning.", projectId: null, entityId: null, memberIds: ["usr_monir", "usr_tanvir", "usr_farhan", "usr_rafi", "usr_sadia"], archived: false, postLevel: "member" },
  { id: "ch_lab_hiring", kind: "private", name: "lab-hiring", topic: "Research assistant hiring.", projectId: null, entityId: "lab", memberIds: ["usr_monir", "usr_ayesha", "usr_tahmina"], archived: false, postLevel: "member" },
  { id: "ch_devops", kind: "private", name: "devops", topic: "Servers, deploys and on-call.", projectId: null, entityId: "solutions", memberIds: ["usr_farhan", "usr_misbah", "usr_imran"], archived: false, postLevel: "member" },
  { id: "dm_farhan_misbah", kind: "dm", name: "", topic: null, projectId: null, entityId: null, memberIds: ["usr_farhan", "usr_misbah"], archived: false, postLevel: "member" },
  { id: "dm_misbah_nadia", kind: "dm", name: "", topic: null, projectId: null, entityId: null, memberIds: ["usr_misbah", "usr_nadia"], archived: false, postLevel: "member" },
  { id: "dm_farhan_imran_misbah", kind: "dm", name: "", topic: null, projectId: null, entityId: null, memberIds: ["usr_farhan", "usr_imran", "usr_misbah"], archived: false, postLevel: "member" },
  { id: "dm_ayesha_nadia", kind: "dm", name: "", topic: null, projectId: null, entityId: null, memberIds: ["usr_ayesha", "usr_nadia"], archived: false, postLevel: "member" },
  { id: "dm_farhan_tanvir", kind: "dm", name: "", topic: null, projectId: null, entityId: null, memberIds: ["usr_farhan", "usr_tanvir"], archived: false, postLevel: "member" },
  { id: "dm_monir_tanvir", kind: "dm", name: "", topic: null, projectId: null, entityId: null, memberIds: ["usr_monir", "usr_tanvir"], archived: false, postLevel: "member" },
  { id: "dm_nadia_tahmina", kind: "dm", name: "", topic: null, projectId: null, entityId: null, memberIds: ["usr_nadia", "usr_tahmina"], archived: false, postLevel: "member" },
];

const png = (name: string, sizeBytes: number) => ({ name, sizeBytes, mimeType: "image/png" });

export const MESSAGE_SEEDS: Record<string, SeedRow[]> = {
  ch_scriptor: [
    [null, -73.2, "Imran Hossain joined #scriptor", { system: "joined" }],
    ["usr_rafi", -72.5, "Good morning all. Sprint 14 starts today and ends Thu 26 Nov. The board is updated, please pick your cards by lunch."],
    ["usr_farhan", -72.3, "Thanks Rafi. Priorities: 1) PDF export for the court clerks, 2) Bangla OCR accuracy on the old ledgers, 3) sign-in with 2FA."],
    ["usr_misbah", -72.25, "I'll take the 2FA sign-in."],
    ["usr_imran", -72.2, "PDF export for me then"],
    ["usr_karim", -71, "Uploaded the export dialog mockups. Two options, feedback welcome.", {
      attachments: [png("export-dialog-options.png", 1_420_000)],
      reactions: { "👀": ["usr_farhan", "usr_rafi"] },
      replies: [
        ["usr_farhan", -70.6, "Option B. The clerks will not read the long text in A."],
        ["usr_rafi", -70.5, "Agree, B."],
        ["usr_karim", -70.2, "Noted, going with B."],
      ],
    }],
    ["usr_farhan", -69.5, "@Imran the court sample files are in the shared drive under Scriptor/Samples/2026. Please don't commit them to git, they have real case numbers."],
    ["usr_imran", -69.4, "Got it bhai, thanks"],
    ["usr_rafi", -66, "Reminder: the demo with the District Court team is on Thursday at 3 pm. Export needs to work by Wednesday evening."],
    [BOT_ID, -65.9, "Card moved to In progress: Export judgments as PDF (Imran Hossain)"],
    ["usr_misbah", -64, "TOTP setup screen is done on my branch: QR code, six-digit check and recovery codes."],
    ["usr_farhan", -49, "Morning. Staging was down for 20 minutes around 9, the D1 migration ran twice. Fixed now, nothing lost."],
    ["usr_rafi", -48.8, "Thanks for the quick fix."],
    ["usr_karim", -48.5, "", { media: { kind: "gif", title: "Thumbs up" } }],
    ["usr_imran", -47, "PDF export question: do we render on the server or in the browser?", {
      replies: [
        ["usr_farhan", -46.9, "Browser. The free Workers plan gives us 10 ms of CPU per request, a PDF would blow that. See decision 0005."],
        ["usr_imran", -46.7, "Makes sense, switching to the browser renderer."],
        ["usr_misbah", -46.5, "pdf-lib worked fine in the invoice spike, happy to pair on it."],
      ],
    }],
    ["usr_misbah", -45, "2FA PR is up for review: authenticator app, email fallback and recovery codes. @Farhan when you have a moment.", { edited: true }],
    ["usr_farhan", -44.5, "Reviewing after lunch."],
    ["usr_farhan", -41, "Left a few comments. Mostly naming, and the rate limit should be per account and per IP."],
    ["usr_misbah", -40.8, "Fixed both and pushed."],
    ["usr_farhan", -40.7, "✅"],
    [BOT_ID, -39, "Pull request merged: Sign in with 2FA (#142)"],
    ["usr_misbah", -38.9, "", { media: { kind: "sound", title: "Applause" } }],
    ["usr_rafi", -25, "Standup notes: export 70%, OCR accuracy 91% on the 1990s ledgers, 2FA done. Blocker: we still need the court's letterhead file.", { pinned: true }],
    ["usr_karim", -24.8, "I emailed the court office for the letterhead, they said tomorrow."],
    ["usr_imran", -23, "Export works for single judgments. Multi-page ones with tables still break the layout.", {
      attachments: [{ name: "export-test-04.pdf", sizeBytes: 820_000, mimeType: "application/pdf" }],
    }],
    ["usr_farhan", -22.9, "Tables are the hard part. Try splitting rows at the page boundary instead of scaling the table down."],
    ["usr_imran", -20, "Row splitting works 🎉 Pushing to staging."],
    ["usr_rafi", -19.9, "Great work Imran!", { reactions: { "🎉": ["usr_farhan", "usr_karim", "usr_misbah"], "👏": ["usr_karim"] } }],
    ["usr_farhan", -18, "Heads up: I'll be at the Lab on Wednesday morning for the sensor review, reachable on chat."],
    [BOT_ID, -2, "Reminder: demo with the District Court team tomorrow at 3 PM."],
    ["usr_karim", -1.8, "The letterhead arrived. I added it to the export template, preview attached.", {
      attachments: [png("court-letterhead-preview.png", 640_000)],
      reactions: { "🔥": ["usr_rafi"] },
    }],
    ["usr_farhan", -1.5, "Looks right. @Misbah can you check the export on Safari and Firefox before the demo?", { pinned: true }],
    ["usr_rafi", -1.2, "Also please update your cards by end of day, I'll prepare the demo checklist tonight."],
    ["usr_imran", -0.9, "Staging has the new build, 0.9.3."],
    ["usr_farhan", -0.5, "@everyone short sync at 4 pm today to rehearse the demo."],
  ],
  ch_ledger: [
    ["usr_rafi", -60, "Shop owners in Mirpur tested the offline mode yesterday. Main feedback: bigger numbers on the sales screen."],
    ["usr_karim", -59, "I'll bump the figures to 20px and check the contrast."],
    ["usr_misbah", -28, "Sync conflict fix is merged. If two phones edit the same sale, the later edit wins and the other one is kept in history."],
    ["usr_rafi", -27.5, "Perfect, that was the top complaint."],
  ],
  ch_monsoon: [
    ["usr_ayesha", -72, "Sylhet station 2 battery dropped to 40% overnight. The solar panel might be dirty again."],
    ["usr_tahmina", -71.5, "I'll ask the caretaker to clean it, he goes up on Mondays."],
    ["usr_nadia", -49, "Rain data for last week is uploaded: 7 days, no gaps.", {
      attachments: [{ name: "sylhet-rain-week46.csv", sizeBytes: 2_200_000, mimeType: "text/csv" }],
      reactions: { "👍": ["usr_ayesha", "usr_rafi"], "🎉": ["usr_tahmina"] },
      replies: [
        ["usr_ayesha", -48.5, "Great. Can you add the river level column next time?"],
        ["usr_nadia", -48.2, "Yes, I'll merge it in from station 3."],
      ],
    }],
    ["usr_rafi", -25, "Budget check: Thursday's field trip goes under the travel head. Keep the receipts for the expense request."],
    ["usr_ayesha", -4, "Trip plan for Thursday: leave 6 am from the Lab, back by 8 pm. @Nadia please bring the spare probes and the laptop with the logger software.", { pinned: true }],
    ["usr_tahmina", -3.9, "I'll book the microbus."],
    ["usr_ayesha", -1, "Forecast says heavy rain after 2 pm in Sylhet, let's finish the station 2 work before lunch."],
  ],
  ch_bangla_nlp: [
    ["usr_tahmina", -70, "Corpus count: 1.2 million sentences after deduplication."],
    ["usr_ayesha", -46, "Tokenizer v2 handles conjuncts (যুক্তাক্ষর) much better. Test set accuracy is 96.4%."],
    ["usr_nadia", -45.8, "Annotation batch 7 is done, 2,000 sentences.", {
      attachments: [{ name: "labels-batch-07.csv", sizeBytes: 1_100_000, mimeType: "text/csv" }],
    }],
    ["usr_tahmina", -6, "The paper draft for the BLP workshop is in the shared folder. Comments by Sunday please."],
  ],
  ch_website: [
    ["usr_imran", -1101, "Redirects from the old URLs are in place."],
    ["usr_karim", -1100, "Final pages are live. Archiving this channel, thanks all."],
  ],
  ch_general: [
    ["usr_tanvir", -73, "Welcome to the new week, everyone. A few Log Books for last week are still missing, please fill them in today."],
    ["usr_sadia", -50, "The office closes at 3 pm on Thursday 26 Nov for the electrical inspection. Please plan around it.", {
      replies: [
        ["usr_nadia", -49.6, "Will the Lab building also close?"],
        ["usr_sadia", -49.5, "Yes, both floors."],
      ],
    }],
    ["usr_monir", -26, "Congratulations to the Monsoon Sensors team: the Sylhet station sent its first full week of rain data without a gap. Excellent work.", {
      reactions: { "👏": ["usr_tanvir", "usr_farhan", "usr_rafi", "usr_misbah", "usr_tahmina"], "🎉": ["usr_karim", "usr_sadia"] },
    }],
    ["usr_ayesha", -25.5, "Thank you sir! Nadia and Tahmina did the heavy lifting in the field."],
    ["usr_sadia", -3, "Lost and found: a black umbrella and a tiffin box in the meeting room. Collect them from the front desk."],
    ["usr_tanvir", -1, "Finance reminder: November expense requests should be in by Thursday 26 Nov."],
  ],
  ch_announcements: [
    ["usr_monir", -98, "Big-Matrix Ops is now our workspace for projects, chat and Log Books. Please stop using the old WhatsApp groups for work by 1 December.", { pinned: true }],
    ["usr_tanvir", -26.5, "Office holiday: 16 December, Victory Day. Company and Lab are both closed."],
    ["usr_sadia", -4, "Ruma Begum joins the Lab as a Research Assistant on Sunday 22 Nov. Please make her welcome."],
  ],
  ch_lab_general: [
    [null, -100, "Tahmina Akter joined #lab-general", { system: "joined" }],
    ["usr_ayesha", -74, "Lab meeting moves to Monday 11 am this week."],
    ["usr_tahmina", -48, "The new GPU workstation is set up in room 3. Book time on the sheet by the door."],
    ["usr_nadia", -47.9, "🙌"],
    [BOT_ID, -20, "Log Book reminder: 2 people at the Lab have not logged last week."],
    ["usr_ayesha", -3.5, "Who has the spare soil moisture probes? I need two for Thursday's Sylhet trip."],
    ["usr_nadia", -3.2, "I have one in my drawer, @Tahmina had the other."],
  ],
  ch_random: [
    ["usr_rafi", -51, "Lunch order from Star Kabab, collecting names till 12:30. Kacchi or tehari?", {
      replies: [
        ["usr_misbah", -50.9, "Kacchi please"],
        ["usr_imran", -50.8, "Tehari, with extra borhani"],
        ["usr_karim", -50.7, "Kacchi"],
      ],
    }],
    ["usr_imran", -27, "Anyone watching the Bangladesh vs Zimbabwe match tonight? 🏏"],
    ["usr_karim", -26.9, "", { media: { kind: "gif", title: "Cricket celebration" } }],
    [null, -26.8, "Abdul Karim left #random", { system: "left" }],
    [null, -26.7, "Abdul Karim joined #random", { system: "joined" }],
    ["usr_misbah", -2.5, "Cha break at 11? ☕"],
    ["usr_nadia", -2.4, "☕"],
    ["usr_farhan", -2.3, "Coming in 5"],
  ],
  ch_leads: [
    ["usr_tanvir", -50, "Q4 hiring: one more developer for Company and a research assistant for the Lab. Ruma starts on Sunday."],
    ["usr_monir", -49.8, "Approved. Farhan, please share the developer job post draft by Thursday."],
    ["usr_farhan", -24, "The draft is in the shared folder. The salary band matches the Finance sheet."],
    ["usr_rafi", -5, "Scriptor demo tomorrow, we're in good shape. Risk: Safari export is not tested yet."],
    ["usr_tanvir", -4.8, "Thanks. @Farhan tell me if you need anyone from the Lab to help test."],
  ],
  ch_lab_hiring: [
    ["usr_ayesha", -30, "Shortlist for the research assistant post: 4 candidates, interviews next week."],
    ["usr_monir", -29, "Please include one practical task on data cleaning."],
  ],
  ch_devops: [
    ["usr_farhan", -49.2, "Postmortem for this morning: the D1 migration ran twice because the deploy retried. Adding a migration lock."],
    ["usr_imran", -30, "Worker CPU time is at 6 ms p95 on the board endpoint. Close to the 10 ms limit."],
    ["usr_farhan", -29.5, "Let's batch the card queries. @Misbah can you take that after 2FA?"],
    ["usr_misbah", -29.4, "Yes, on it tomorrow."],
  ],
  dm_farhan_misbah: [
    ["usr_farhan", -46, "Nice work on the 2FA flow. Can you also add the recovery code download?"],
    ["usr_misbah", -45.9, "Already there, it's on the last step."],
    ["usr_farhan", -3, "Are you free at 2 to look at the Safari export bug together?"],
  ],
  dm_misbah_nadia: [
    ["usr_nadia", -27, "Hi Misbah, the Log Book page shows my week as missing but I submitted on Thursday. Is that a bug?"],
    ["usr_misbah", -26.8, "Looks like the week boundary was off by an hour. Fixed on staging, can you check?"],
    ["usr_nadia", -1.6, "Checked, it shows Submitted now. Thanks a lot!"],
  ],
  dm_farhan_imran_misbah: [
    ["usr_imran", -20, "Can we split the export work: I do tables, Misbah does the cover page?"],
    ["usr_farhan", -19.8, "Fine by me."],
    ["usr_misbah", -19.7, "Sure 👍"],
  ],
  dm_ayesha_nadia: [
    ["usr_ayesha", -6, "Can you send me the station 2 photos from the last trip?"],
    ["usr_nadia", -5.5, "Sending now", { attachments: [{ name: "station2-photos.zip", sizeBytes: 18_400_000, mimeType: "application/zip" }] }],
  ],
  dm_farhan_tanvir: [
    ["usr_tanvir", -28, "Can you join the budget review on Sunday at 11?"],
    ["usr_farhan", -27.9, "Yes, I'll bring the server cost numbers."],
  ],
  dm_monir_tanvir: [
    ["usr_monir", -8, "Tanvir, please review the Lab's November expenses before Thursday."],
    ["usr_monir", -2.2, "Also the grant report for the ICT Division is due on 30 Nov. @Tanvir can you own it?"],
  ],
  dm_nadia_tahmina: [
    ["usr_tahmina", -30, "Can you cover the annotation review on Sunday? I'm at the conference."],
    ["usr_nadia", -29, "Yes, no problem."],
  ],
};

/** Where each test viewer last read, so some channels start unread. */
export const LAST_READ_SEEDS: [viewerId: string, channelId: string, hours: number][] = [
  ["usr_misbah", "ch_scriptor", -1.9],
  ["usr_misbah", "ch_general", -3.5],
  ["usr_misbah", "dm_farhan_misbah", -45],
  ["usr_misbah", "dm_misbah_nadia", -26],
  ["usr_farhan", "ch_scriptor", -1.3],
  ["usr_farhan", "ch_leads", -5.5],
  ["usr_farhan", "ch_random", -27],
  ["usr_tanvir", "ch_leads", -24.5],
  ["usr_tanvir", "ch_general", -26.2],
  ["usr_tanvir", "dm_monir_tanvir", -9],
  ["usr_nadia", "ch_monsoon", -4.5],
  ["usr_nadia", "ch_bangla_nlp", -7],
  ["usr_nadia", "ch_lab_general", -21],
  ["usr_nadia", "dm_ayesha_nadia", -6.5],
];

function seed(): ChatState {
  const channels: StoredChannel[] = CHANNEL_SEEDS.map((c) => ({ ...c, createdAt: "2025-03-02T04:00:00Z" }));
  const messages: StoredMessage[] = [];
  let n = 0;
  const id = () => `msg_seed${String(++n).padStart(4, "0")}`;
  const make = (channelId: string, authorId: string | null, hours: number, text: string, extra: SeedExtra = {}, root: string | null = null): StoredMessage => ({
    id: id(),
    channelId,
    threadRootId: root,
    alsoInChannel: false,
    kind: extra.system ? "system" : "message",
    systemEvent: extra.system ?? null,
    authorId,
    text,
    attachments: (extra.attachments ?? []).map((a, i) => ({ ...a, id: `att_${n}_${i}` })),
    media: extra.media ?? null,
    reactions: Object.entries(extra.reactions ?? {}).map(([emoji, personIds]) => ({ emoji, personIds })),
    pinned: extra.pinned ?? false,
    createdAt: hoursFromNow(hours),
    editedAt: extra.edited ? hoursFromNow(hours + 0.1) : null,
    deletedAt: null,
  });
  for (const [channelId, rows] of Object.entries(MESSAGE_SEEDS)) {
    for (const [authorId, hours, text, extra] of rows) {
      const root = make(channelId, authorId, hours, text, extra);
      messages.push(root);
      for (const [replyAuthor, replyHours, replyText] of extra?.replies ?? []) {
        messages.push(make(channelId, replyAuthor, replyHours, replyText, {}, root.id));
      }
    }
  }
  messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lastRead = new Map(LAST_READ_SEEDS.map(([v, c, h]) => [key(v, c), hoursFromNow(h)] as const));
  return {
    channels,
    messages,
    lastRead,
    seen: new Map(lastRead),
    muted: new Set([key("usr_farhan", "ch_random")]),
    notifyMentions: new Set(),
    clutter: new Set(),
    simulated: new Set(),
  };
}

let state: ChatState = seed();

/** Puts the mock chat back to its seed. For tests. */
export function resetMockChat(): void {
  state = seed();
  resetMockChatCategories();
}

// --- Access ---

function projectMembers(channel: StoredChannel): string[] {
  const project = projectSeeds.find((p) => p.id === channel.projectId);
  return project ? [...project.memberIds] : [];
}

function memberIdsOf(channel: StoredChannel): string[] {
  if (channel.memberIds) return channel.memberIds;
  if (channel.kind === "project") return projectMembers(channel);
  if (channel.entityId) return activePeople().filter((p) => p.entityIds.includes(channel.entityId as EntityId)).map((p) => p.id);
  return activePeople().map((p) => p.id);
}

function canRead(channel: StoredChannel, who: Person): boolean {
  if (channel.kind === "dm" || channel.kind === "private") return memberIdsOf(channel).includes(who.id);
  if (channel.kind === "project") return memberIdsOf(channel).includes(who.id) || hasLevel("admin", who);
  return true;
}

function postRestriction(channel: StoredChannel, who: Person): string | null {
  if (channel.archived) return "This channel is archived. You can read it, but not post.";
  if (!hasLevel(channel.postLevel, who)) return `Only Admins and Superadmins post in #${channel.name}.`;
  return null;
}

function forbidden(): never {
  throw new ApiError("forbidden", "You are not a member of this conversation.", 403);
}

function readableChannel(channelId: string, who: Person = viewer()): StoredChannel {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel) notFound("That conversation");
  if (!canRead(channel, who)) forbidden();
  return channel;
}

/** Project channel id of a project, for the card-to-chat mock. */
export function mockProjectChannelId(projectId: string): string | null {
  return state.channels.find((c) => c.kind === "project" && c.projectId === projectId)?.id ?? null;
}

/** Merge state of project activity lines: key to { message id, when, details }. Same rules as the conversation object. */
const activityMerges = new Map<string, { id: string; at: number; details: string[] }>();
const ACTIVITY_MERGE_MS = 5 * 60_000;

/**
 * A project activity event line in the project's channel ("Misbah Khan created SCR-42 Fix login"), as the API posts
 * after a project change. With `mergeKey`, a detail joins the line that key made last while it is the newest in the
 * channel and under 5 minutes old. No unread counts, no notifications.
 */
export function mockPostProjectActivity(projectId: string, head: string, detail?: string, mergeKey?: string): void {
  const channel = state.channels.find((c) => c.kind === "project" && c.projectId === projectId);
  if (!channel || channel.archived) return;
  const now = Date.now();
  const text = (details: string[]) => (details.length ? `${head}: ${details.join("; ")}` : head);
  const newest = state.messages.filter((m) => m.channelId === channel.id && !m.threadRootId).at(-1);
  const last = mergeKey ? activityMerges.get(mergeKey) : undefined;
  if (mergeKey && last && newest?.id === last.id && !newest.deletedAt && now - last.at <= ACTIVITY_MERGE_MS) {
    const details = detail && !last.details.includes(detail) ? [...last.details, detail] : last.details;
    newest.text = text(details);
    activityMerges.set(mergeKey, { id: newest.id, at: now, details });
    return;
  }
  const details = detail ? [detail] : [];
  const id = newId("msg");
  state.messages.push({
    id,
    channelId: channel.id,
    threadRootId: null,
    alsoInChannel: false,
    kind: "system",
    systemEvent: "activity",
    authorId: null,
    text: text(details),
    attachments: [],
    media: null,
    reactions: [],
    pinned: false,
    createdAt: stamp(),
    editedAt: null,
    deletedAt: null,
  });
  if (mergeKey) activityMerges.set(mergeKey, { id, at: now, details });
}

/** A channel the signed-in person may read, or null (the card source check in the projects mock). */
export function mockReadableChannel(channelId: string): { id: string; name: string; projectId: string | null } | null {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel || !canRead(channel, viewer())) return null;
  return { id: channel.id, name: channel.name, projectId: channel.projectId };
}

/** A secret message is visible only to its audience. */
function seesMessage(m: StoredMessage, who: Person): boolean {
  return !m.secretTo || m.secretTo.includes(who.id);
}

function readableMessage(messageId: string, who: Person = viewer()): StoredMessage {
  const message = state.messages.find((m) => m.id === messageId);
  if (!message || !seesMessage(message, who)) notFound("That message");
  readableChannel(message.channelId, who);
  return message;
}

function ownMessage(messageId: string): StoredMessage {
  const message = readableMessage(messageId);
  if (message.authorId !== viewer().id) {
    throw new ApiError("forbidden", "You can only change your own messages.", 403);
  }
  return message;
}

// --- Views ---

function inChannelList(m: StoredMessage): boolean {
  return m.threadRootId === null || m.alsoInChannel;
}

function lastReadAt(viewerId: string, channelId: string): string {
  return state.lastRead.get(key(viewerId, channelId)) ?? FIXTURE_NOW;
}

function mentionCandidates(): Person[] {
  return activePeople();
}

/** User groups in the mock. Mentions of their handles reach their members. */
const groupStore: ChatUserGroup[] = [{ id: "grp_leads", name: "Leads", handle: "leads", memberIds: ["usr_farhan", "usr_rafi"], createdBy: "usr_tanvir" }];

function replyToOf(m: StoredMessage, who: Person): ChatReplyTo | null {
  const answered = m.replyToId && !m.deletedAt ? state.messages.find((x) => x.id === m.replyToId) : undefined;
  if (!answered || !seesMessage(answered, who)) return null;
  const bot = answered.authorId === BOT_ID;
  const deleted = answered.deletedAt !== null;
  return {
    id: answered.id,
    authorId: bot ? null : answered.authorId,
    authorName: bot ? BOT.name : ((answered.authorId && personById(answered.authorId)?.name) || "Someone"),
    text: deleted ? "" : replyExcerpt(answered),
    deleted,
  };
}

function toRecord(m: StoredMessage, who: Person): ChatMessageRecord {
  const author = m.authorId === BOT_ID ? BOT : m.authorId ? personById(m.authorId) : undefined;
  const deleted = m.deletedAt !== null;
  const text = deleted ? "" : m.text;
  const parsed = parseMentions(text, mentionCandidates(), groupStore);
  const replies = state.messages.filter((r) => r.threadRootId === m.id && r.deletedAt === null && seesMessage(r, who));
  const channel = state.channels.find((c) => c.id === m.channelId);
  const bot = m.authorId === BOT_ID;
  const baseClutter = m.kind === "system" || bot || m.media !== null || isEmojiOnly(text);
  return {
    id: m.id,
    channelId: m.channelId,
    threadRootId: m.threadRootId,
    alsoInChannel: m.alsoInChannel,
    replyTo: replyToOf(m, who),
    kind: m.kind,
    systemEvent: m.systemEvent,
    author: author ? ("handle" in author ? author : chatPerson(author)) : null,
    bot,
    text,
    mentions: parsed.ids.map((id) => {
      const p = personById(id) as Person;
      return { id, handle: handleFor(p.name), name: p.name };
    }),
    mentionsEveryone: parsed.everyone,
    attachments: deleted ? [] : m.attachments,
    media: deleted ? null : m.media?.kind === "clip" ? refreshClipMedia(m.media) : m.media?.kind === "poll" && m.media.poll ? { ...m.media, poll: viewPoll(m.media.poll, m.votes ?? {}, who.id, Date.now()) } : m.media,
    reactions: deleted
      ? []
      : m.reactions
          .filter((r) => r.personIds.length > 0)
          .map((r) => ({
            emoji: r.emoji,
            count: r.personIds.length,
            mine: r.personIds.includes(who.id),
            names: r.personIds.filter((id) => id !== who.id).map((id) => personById(id)?.name ?? "Someone"),
          })),
    replyCount: replies.length,
    lastReplyAt: replies.length ? (replies[replies.length - 1] as StoredMessage).createdAt : null,
    pinned: m.pinned && !deleted,
    clutter: baseClutter && replies.length === 0,
    createdAt: m.createdAt,
    editedAt: m.editedAt,
    deletedAt: m.deletedAt,
    secretTo: m.secretTo ?? null,
    urgent: m.urgent ?? false,
  };
}

function channelMessages(channelId: string, who: Person = viewer()): StoredMessage[] {
  return state.messages.filter((m) => m.channelId === channelId && seesMessage(m, who));
}

function unreadFor(channel: StoredChannel, who: Person): { count: number; mentioned: boolean } {
  const since = lastReadAt(who.id, channel.id);
  let count = 0;
  let mentioned = false;
  for (const m of channelMessages(channel.id, who)) {
    if (!inChannelList(m) || m.kind === "system" || m.deletedAt || m.authorId === who.id || m.createdAt <= since) continue;
    count += 1;
    const parsed = parseMentions(m.text, mentionCandidates(), groupStore);
    if (parsed.everyone || parsed.ids.includes(who.id)) mentioned = true;
  }
  return { count, mentioned };
}

function summary(channel: StoredChannel, who: Person): ChannelSummary {
  const members = memberIdsOf(channel);
  const others = channel.kind === "dm" ? members.filter((id) => id !== who.id).map((id) => chatPerson(personById(id) as Person)) : [];
  const unread = unreadFor(channel, who);
  const last = channelMessages(channel.id, who).filter(inChannelList).at(-1);
  const restriction = postRestriction(channel, who);
  return {
    id: channel.id,
    kind: channel.kind,
    name: channel.kind === "dm" ? others.map((p) => p.name).join(", ") || who.name : channel.name,
    topic: channel.topic,
    projectId: channel.projectId,
    entityId: channel.entityId,
    people: others,
    memberCount: members.length,
    unreadCount: unread.count,
    mentioned: unread.mentioned,
    muted: state.muted.has(key(who.id, channel.id)),
    notifyLevel: state.muted.has(key(who.id, channel.id)) ? "nothing" : state.notifyMentions.has(key(who.id, channel.id)) ? "mentions" : "all",
    archived: channel.archived,
    canArchive: who.level === "superadmin" && channel.kind !== "dm",
    canDelete: who.level === "superadmin" && (channel.kind === "company" || channel.kind === "private"),
    canPost: restriction === null,
    postRestriction: restriction,
    lastMessageAt: last?.createdAt ?? null,
    ...mockTextCategory(channel.id, ownCategory(channel)),
  };
}

function ownCategory(channel: StoredChannel): string | null {
  return textChannelCategory({ kind: channel.kind, projectId: channel.projectId, entityId: channel.entityId, postLevel: channel.postLevel });
}

function detail(channel: StoredChannel, who: Person): ChannelDetail {
  return {
    ...summary(channel, who),
    members: memberIdsOf(channel)
      .map((id) => personById(id))
      .filter((p): p is Person => Boolean(p))
      .map(chatPerson)
      .sort((a, b) => a.name.localeCompare(b.name)),
    pinnedCount: channelMessages(channel.id).filter((m) => m.pinned && !m.deletedAt).length,
    lastReadAt: lastReadAt(who.id, channel.id),
    clearClutter: state.clutter.has(key(who.id, channel.id)),
    // The fixtures' people have read everything unless a seed says otherwise.
    reads: memberIdsOf(channel)
      .filter((id) => id !== who.id)
      .map((id) => ({ personId: id, at: state.seen.get(key(id, channel.id)) ?? FIXTURE_NOW })),
  };
}

/** A time for a new message: now, but never before the newest message (fixtures sit at FIXTURE_NOW). */
function stamp(): string {
  const newest = state.messages.reduce((max, m) => (m.createdAt > max ? m.createdAt : max), "");
  const now = Date.now();
  const floor = newest ? Date.parse(newest) + 1000 : now;
  return new Date(Math.max(now, floor)).toISOString();
}

function byGroup(list: ChannelSummary[], who: Person): ChannelGroups {
  const byName = (a: ChannelSummary, b: ChannelSummary) => a.name.localeCompare(b.name);
  const byRecent = (a: ChannelSummary, b: ChannelSummary) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "");
  // Archived channels go last in their group; the sidebar hides them until "Show archived".
  const activeFirst = (kind: ChannelKind) => {
    const group = list.filter((c) => c.kind === kind);
    return [...group.filter((c) => !c.archived).sort(byName), ...group.filter((c) => c.archived).sort(byName)];
  };
  return {
    projects: activeFirst("project"),
    company: activeFirst("company"),
    private: activeFirst("private"),
    direct: list.filter((c) => c.kind === "dm").sort(byRecent),
    canCreateChannel: hasLevel("admin"),
    categories: mockCategoriesFor(who, list),
    canManageCategories: hasLevel("admin"),
  };
}

function offline(): boolean {
  return typeof navigator !== "undefined" && (navigator as { onLine?: boolean }).onLine === false;
}

// --- Simulated live events ---

const INCOMING: Record<string, [authorId: string, text: string]> = {
  ch_scriptor: ["usr_imran", "Safari export looks fine on my Mac. Firefox has a font issue in the header, checking now."],
  ch_ledger: ["usr_karim", "New sales screen mockup with the bigger figures is on the card."],
  ch_monsoon: ["usr_tahmina", "Microbus is booked for 6 am Thursday. The driver's number is on the trip card."],
  ch_bangla_nlp: ["usr_ayesha", "Left comments on section 3 of the paper draft."],
  ch_general: ["usr_sadia", "Fresh singara in the pantry, first come first served."],
  ch_announcements: ["usr_tanvir", "Reminder: this week's Log Books are due tomorrow, Thursday."],
  ch_lab_general: ["usr_tahmina", "The spare probe is in the blue box on my desk."],
  ch_random: ["usr_rafi", "Cha at 4 today?"],
};
const GENERIC_REPLIES = ["Sounds good, thanks.", "On it.", "I'll check and get back to you before lunch."];

function simulatedSender(channel: StoredChannel, who: Person): [Person, string] | null {
  const members = memberIdsOf(channel).filter((id) => id !== who.id);
  const canned = INCOMING[channel.id];
  if (canned && members.includes(canned[0])) return [personById(canned[0]) as Person, canned[1]];
  const online = members.map(personById).filter((p): p is Person => Boolean(p) && p?.status === "active");
  const sender = online.find((p) => PRESENCE[p.id] === "online") ?? online[0];
  if (!sender) return null;
  return [sender, GENERIC_REPLIES[channel.id.length % GENERIC_REPLIES.length] as string];
}

// ---------- Mock ----------

export function mockChatApi(): ChatApi {
  /** Saved messages per person, newest last. */
  const reminderStore = new Map<string, ChatReminder[]>();
  const scheduledStore = new Map<string, ChatScheduledMessage[]>();
  const savedBy = new Map<string, { messageId: string; channelId: string; authorName: string; excerpt: string; savedAt: string }[]>();
  return {
    unreadCount: () =>
      mockList(
        () => {
          const who = viewer();
          return state.channels
            .filter((c) => canRead(c, who) && !state.muted.has(key(who.id, c.id)))
            .reduce((sum, c) => sum + unreadFor(c, who).count, 0);
        },
        () => 0,
      ),

    channels: () =>
      mockList(
        () => {
          const who = viewer();
          return byGroup(state.channels.filter((c) => canRead(c, who)).map((c) => summary(c, who)), who);
        },
        () => ({ projects: [], company: [], private: [], direct: [], canCreateChannel: hasLevel("admin"), categories: [], canManageCategories: hasLevel("admin") }),
      ),

    ...mockCategoryMethods({
      ownText: (id) => {
        const channel = state.channels.find((c) => c.id === id);
        return channel && channel.kind !== "dm" ? ownCategory(channel) : undefined;
      },
    }),

    channel: (channelId) => mockRead(() => detail(readableChannel(channelId), viewer())),

    messages: (channelId, options = {}) =>
      mockList(
        () => {
          const who = viewer();
          readableChannel(channelId, who);
          const list = channelMessages(channelId).filter(inChannelList);
          let end = list.length;
          if (options.before) {
            const at = list.findIndex((m) => m.id === options.before);
            if (at < 0) invalid("That page of messages is no longer available. Reload the conversation.");
            end = at;
          }
          const start = Math.max(0, end - PAGE_SIZE);
          const items = list.slice(start, end).map((m) => toRecord(m, who));
          return { items, nextCursor: start > 0 ? (list[start] as StoredMessage).id : null };
        },
        () => {
          readableChannel(channelId);
          return { items: [], nextCursor: null };
        },
      ),

    gifs: (options) => mockGifs(options),
    send: (channelId, input) =>
      mockWrite(() => {
        if (offline()) throw new ApiError("network_error", "Message not sent. You are offline.", 0);
        const who = viewer();
        const channel = readableChannel(channelId, who);
        const restriction = postRestriction(channel, who);
        if (restriction) throw new ApiError("forbidden", restriction, 403);
        const text = input.text.trim();
        if (!text && !(input.attachments?.length) && !input.clipId && !input.gif && !input.poll) invalid("Write a message or attach a file.");
        if (input.poll) {
          if (input.poll.options.length < 2 || input.poll.options.length > 10 || input.poll.options.some((o) => !o.trim())) invalid("A poll needs 2 to 10 options, none empty.");
          if (!input.poll.question.trim()) invalid("Write the question.");
        }
        if (input.secretTo && channel.kind === "dm") invalid("A direct message is already private. Send it as it is.");
        const secret = input.threadRootId && state.messages.find((m) => m.id === input.threadRootId)?.secretTo ? state.messages.find((m) => m.id === input.threadRootId)?.secretTo : input.secretTo ? [...new Set([who.id, ...input.secretTo])] : undefined;
        const clipMedia = input.clipId ? clipMediaFor(input.clipId) : null;
        if (input.clipId && !clipMedia) invalid("That clip was removed.");
        if (text.length > 4000) invalid("Messages can be up to 4,000 characters. Split it into two.");
        if (input.clientId) {
          const existing = state.messages.find((m) => m.clientId === input.clientId && m.authorId === who.id);
          if (existing) return toRecord(existing, who);
        }
        if (input.threadRootId) {
          const root = readableMessage(input.threadRootId, who);
          if (root.channelId !== channelId || root.threadRootId) invalid("Reply to a message in this conversation.");
        }
        const answered = input.replyToId ? readableMessage(input.replyToId, who) : undefined;
        if (answered && (input.threadRootId || answered.channelId !== channelId || answered.kind === "system" || !inChannelList(answered))) invalid("Reply to a message in the channel, or use Reply in thread.");
        const message: StoredMessage = {
          id: newId("msg"),
          channelId,
          threadRootId: input.threadRootId ?? null,
          alsoInChannel: Boolean(input.threadRootId && input.alsoInChannel),
          kind: "message",
          systemEvent: null,
          authorId: who.id,
          text: input.poll && !text ? `Poll: ${input.poll.question}` : text,
          attachments: (input.attachments ?? []).map(({ file, ...a }) => {
            const id = newId("att");
            if (file) rememberBlob(file, id);
            return { ...a, id };
          }),
          media: input.poll ? { kind: "poll", title: input.poll.question, poll: newPoll(input.poll, Date.now()) } : input.gif ? { kind: "gif", title: input.gif.title, url: input.gif.url, previewUrl: input.gif.previewUrl, width: input.gif.width, height: input.gif.height } : clipMedia,
          reactions: [],
          pinned: false,
          createdAt: stamp(),
          editedAt: null,
          deletedAt: null,
          clientId: input.clientId,
          secretTo: answered?.secretTo ?? secret,
          ...(answered ? { replyToId: answered.id } : {}),
          ...(input.urgent ? { urgent: true } : {}),
        };
        state.messages.push(message);
        state.lastRead.set(key(who.id, channelId), message.createdAt);
        state.seen.set(key(who.id, message.threadRootId ?? channelId), message.createdAt);
        return toRecord(message, who);
      }),

    edit: (messageId, text) =>
      mockWrite(() => {
        const message = ownMessage(messageId);
        if (message.deletedAt) invalid("This message was deleted.");
        const next = text.trim();
        if (!next && message.attachments.length === 0) invalid("Write something, or delete the message instead.");
        if (next !== message.text) {
          message.text = next;
          message.editedAt = new Date().toISOString();
        }
        return toRecord(message, viewer());
      }),

    delete: (messageId) =>
      mockWrite(() => {
        const message = ownMessage(messageId);
        message.deletedAt ??= new Date().toISOString();
        return toRecord(message, viewer());
      }),

    restore: (messageId) =>
      mockWrite(() => {
        const message = ownMessage(messageId);
        message.deletedAt = null;
        return toRecord(message, viewer());
      }),

    react: (messageId, emoji) =>
      mockWrite(() => {
        const who = viewer();
        const message = readableMessage(messageId, who);
        if (message.deletedAt) invalid("This message was deleted.");
        if (!emoji || emoji.length > 16) invalid("Pick an emoji.");
        if (state.channels.find((c) => c.id === message.channelId)?.archived) {
          throw new ApiError("forbidden", "This channel is archived. You can read it, but not react.", 403);
        }
        let reaction = message.reactions.find((r) => r.emoji === emoji);
        if (!reaction) {
          reaction = { emoji, personIds: [] };
          message.reactions.push(reaction);
        }
        reaction.personIds = reaction.personIds.includes(who.id)
          ? reaction.personIds.filter((id) => id !== who.id)
          : [...reaction.personIds, who.id];
        message.reactions = message.reactions.filter((r) => r.personIds.length > 0);
        return toRecord(message, who);
      }),

    vote: (messageId, options) =>
      mockWrite(() => {
        const who = viewer();
        const message = readableMessage(messageId, who);
        if (message.deletedAt) invalid("This message was deleted.");
        const poll = message.media?.kind === "poll" ? message.media.poll : undefined;
        if (!poll) invalid("That message is not a poll.");
        const checked = checkVote(poll, options, Date.now());
        if (!checked.ok) invalid(checked.message);
        message.votes = { ...(message.votes ?? {}), [who.id]: checked.picks };
        return toRecord(message, who);
      }),
    closePoll: (messageId) =>
      mockWrite(() => {
        const who = viewer();
        const message = readableMessage(messageId, who);
        const poll = message.media?.kind === "poll" ? message.media.poll : undefined;
        if (!poll || !message.media) invalid("That message is not a poll.");
        if (message.authorId !== who.id) throw new ApiError("forbidden", "Only the person who started the poll can end it.", 403);
        if (!isPollClosed(poll, Date.now())) message.media = { ...message.media, poll: { ...poll, closedAt: new Date().toISOString() } };
        return toRecord(message, who);
      }),

    thread: (rootId) =>
      mockRead(() => {
        const who = viewer();
        const root = readableMessage(rootId, who);
        if (root.threadRootId) notFound("That thread");
        const channel = readableChannel(root.channelId, who);
        const s = summary(channel, who);
        return {
          root: toRecord(root, who),
          replies: state.messages.filter((m) => m.threadRootId === root.id).map((m) => toRecord(m, who)),
          reads: memberIdsOf(channel).flatMap((id) => {
            const at = state.seen.get(key(id, root.id));
            return at && id !== who.id && (!root.secretTo || root.secretTo.includes(id)) ? [{ personId: id, at }] : [];
          }),
          channel: { id: s.id, kind: s.kind, name: s.name, canPost: s.canPost, postRestriction: s.postRestriction, archived: s.archived },
        };
      }),

    markRead: (channelId) =>
      mockWrite(() => {
        const who = viewer();
        readableChannel(channelId, who);
        const newest = channelMessages(channelId).at(-1)?.createdAt ?? "";
        const now = new Date().toISOString();
        state.lastRead.set(key(who.id, channelId), newest > now ? newest : now);
        state.seen.set(key(who.id, channelId), newest > now ? newest : now);
      }),

    markThreadRead: (rootId) =>
      mockWrite(() => {
        const who = viewer();
        const root = state.messages.find((m) => m.id === rootId && seesMessage(m, who));
        if (!root || root.threadRootId) notFound("That thread");
        readableChannel(root.channelId, who);
        state.seen.set(key(who.id, rootId), stamp());
      }),

    setSaved: (messageId, saved) =>
      mockWrite(() => {
        const who = viewer();
        const message = state.messages.find((m) => m.id === messageId && seesMessage(m, who));
        if (!message || message.deletedAt || message.kind === "system") throw new ApiError("not_found", "That message was not found.", 404);
        readableChannel(message.channelId, who);
        const mine = (savedBy.get(who.id) ?? []).filter((r) => r.messageId !== messageId);
        if (saved) {
          const text = message.text.replace(/\s+/g, " ").trim();
          const author = message.authorId ? personById(message.authorId) : undefined;
          mine.push({ messageId, channelId: message.channelId, authorName: author?.name ?? "Someone", excerpt: text ? text.slice(0, 200) : "Attachment", savedAt: new Date().toISOString() });
        }
        savedBy.set(who.id, mine);
      }),

    savedIds: () => mockRead(() => (savedBy.get(viewer().id) ?? []).map((r) => r.messageId).reverse()),

    saved: () =>
      mockRead(() => {
        const who = viewer();
        const items = [...(savedBy.get(who.id) ?? [])].reverse().flatMap((r) => {
          const channel = state.channels.find((c) => c.id === r.channelId);
          if (!channel || !canRead(channel, who)) return [];
          const gone = state.messages.find((m) => m.id === r.messageId)?.deletedAt;
          return [{ messageId: r.messageId, channelId: r.channelId, channelName: channel.kind === "dm" ? "Direct message" : channel.name, authorName: r.authorName, excerpt: gone ? "" : r.excerpt, savedAt: r.savedAt }];
        });
        return { items, nextCursor: null };
      }),

    createReminder: (input) =>
      mockWrite(() => {
        const who = viewer();
        const at = Date.parse(input.remindAt);
        if (Number.isNaN(at) || at < Date.now() + 60_000) invalid("Choose a time at least a minute from now.", { remindAt: "Choose a later time." });
        if (!input.messageId && !input.note?.trim()) invalid("Write what to be reminded about, or choose a message.", { note: "Write a note." });
        let message: StoredMessage | undefined;
        if (input.messageId) {
          message = state.messages.find((m) => m.id === input.messageId && seesMessage(m, who));
          if (!message || message.deletedAt) throw new ApiError("not_found", "That message was not found.", 404);
          readableChannel(message.channelId, who);
        }
        const reminder: ChatReminder = {
          id: newId("rem"),
          channelId: message?.channelId ?? null,
          messageId: message?.id ?? null,
          note: input.note?.trim() ?? "",
          excerpt: message ? message.text.replace(/\s+/g, " ").trim().slice(0, 140) || "Attachment" : "",
          remindAt: new Date(at).toISOString(),
        };
        reminderStore.set(who.id, [...(reminderStore.get(who.id) ?? []), reminder]);
        return reminder;
      }),

    reminders: () => mockRead(() => [...(reminderStore.get(viewer().id) ?? [])].sort((a, b) => a.remindAt.localeCompare(b.remindAt))),

    cancelReminder: (id) =>
      mockWrite(() => {
        const who = viewer();
        const mine = reminderStore.get(who.id) ?? [];
        if (!mine.some((r) => r.id === id)) throw new ApiError("not_found", "That reminder was not found.", 404);
        reminderStore.set(who.id, mine.filter((r) => r.id !== id));
      }),

    schedule: (channelId, input) =>
      mockWrite(() => {
        const who = viewer();
        const channel = readableChannel(channelId, who);
        const at = Date.parse(input.sendAt);
        if (!input.text.trim()) invalid("Write the message to send.", { text: "Write the message." });
        if (Number.isNaN(at) || at < Date.now() + 60_000) invalid("Choose a time at least a minute from now.", { sendAt: "Choose a later time." });
        const item: ChatScheduledMessage = { id: newId("sch"), channelId, channelName: channel.kind === "dm" ? "Direct message" : channel.name, text: input.text.trim(), sendAt: new Date(at).toISOString() };
        scheduledStore.set(who.id, [...(scheduledStore.get(who.id) ?? []), item]);
        return item;
      }),

    scheduled: () => mockRead(() => [...(scheduledStore.get(viewer().id) ?? [])].sort((a, b) => a.sendAt.localeCompare(b.sendAt))),

    groups: () => mockRead(() => groupStore.map((x) => ({ ...x, memberIds: [...x.memberIds] }))),

    createGroup: (input) =>
      mockWrite(() => {
        const who = viewer();
        const handle = input.handle.trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9_-]{1,29}$/.test(handle)) invalid("Use 2 to 30 lowercase letters, numbers, dashes or underscores, for example lab-team.", { handle: "Pick another handle." });
        if (["everyone", "here", "channel"].includes(handle)) invalid("That name is kept for everyone. Pick another.", { handle: "Pick another handle." });
        if (!input.name.trim()) invalid("Name the group.", { name: "Name the group." });
        if (groupStore.some((x) => x.handle === handle) || people.some((p) => p.status === "active" && handleFor(p.name).toLowerCase() === handle)) conflict(`@${handle} is taken. Pick another name.`);
        const group: ChatUserGroup = { id: newId("grp"), name: input.name.trim(), handle, memberIds: [...new Set(input.memberIds)], createdBy: who.id };
        groupStore.push(group);
        return { ...group };
      }),

    updateGroup: (id, input) =>
      mockWrite(() => {
        const group = groupStore.find((x) => x.id === id);
        if (!group) throw new ApiError("not_found", "That group was not found.", 404);
        if (input.name !== undefined) group.name = input.name.trim() || group.name;
        if (input.memberIds !== undefined) group.memberIds = [...new Set(input.memberIds)];
        return { ...group, memberIds: [...group.memberIds] };
      }),

    deleteGroup: (id) =>
      mockWrite(() => {
        const at = groupStore.findIndex((x) => x.id === id);
        if (at < 0) throw new ApiError("not_found", "That group was not found.", 404);
        groupStore.splice(at, 1);
      }),

    cardLinks: (refs) => mockRead(() => mockCardLinks(refs.slice(0, 20))),
    linkPreview: (url) =>
      mockRead(() => {
        const host = /^https:\/\/([^/\s]+)/.exec(url)?.[1]?.replace(/^www\./, "");
        return host && host.includes(".") ? { url, title: `${host} homepage`, description: "A short description of the page, read by the server.", siteName: host } : null;
      }),

    cancelScheduled: (id) =>
      mockWrite(() => {
        const who = viewer();
        const mine = scheduledStore.get(who.id) ?? [];
        if (!mine.some((r) => r.id === id)) throw new ApiError("not_found", "That scheduled message was not found.", 404);
        scheduledStore.set(who.id, mine.filter((r) => r.id !== id));
      }),

    markUnread: (messageId) =>
      mockWrite(() => {
        const who = viewer();
        const message = state.messages.find((m) => m.id === messageId && seesMessage(m, who));
        if (!message) throw new ApiError("not_found", "That message was not found.", 404);
        const channel = readableChannel(message.channelId, who);
        if (!inChannelList(message)) throw new ApiError("invalid_input", "Mark a message in the channel as unread, not a reply inside a thread.", 400);
        state.lastRead.set(key(who.id, message.channelId), new Date(Date.parse(message.createdAt) - 1).toISOString());
        return { unreadCount: unreadFor(channel, who).count };
      }),

    search: ({ q, channelId }) =>
      mockList(
        () => {
          const who = viewer();
          const f = parseChatSearch(q);
          const query = f.text.toLowerCase();
          if (!f.filtered && query.length < 2) invalid("Type at least 2 characters to search.");
          let channels = channelId ? [readableChannel(channelId, who)] : state.channels.filter((c) => canRead(c, who));
          if (f.channels.length) channels = channels.filter((c) => c.kind !== "dm" && f.channels.some((n) => c.name.toLowerCase().startsWith(n)));
          const ids = new Set(channels.map((c) => c.id));
          const authors = f.from.length
            ? new Set(people.filter((p) => f.from.some((n) => p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(n)))).map((p) => p.id))
            : null;
          return state.messages
            .filter((m) => {
              if (!ids.has(m.channelId) || m.deletedAt || m.kind !== "message" || !seesMessage(m, who)) return false;
              if (query && !m.text.toLowerCase().includes(query)) return false;
              if (authors && !(m.authorId && authors.has(m.authorId))) return false;
              const at = Date.parse(m.createdAt);
              if (f.afterMs !== null && at < f.afterMs) return false;
              if (f.beforeMs !== null && at >= f.beforeMs) return false;
              if (f.urgent && !m.urgent) return false;
              return f.has.every((h) =>
                h === "file" ? m.attachments.length > 0
                : h === "image" ? m.attachments.some((a) => a.mimeType.startsWith("image/"))
                : h === "link" ? /https?:\/\//.test(m.text)
                : h === "pinned" ? m.pinned
                : m.media?.kind === h,
              );
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 50)
            .map((m) => {
              const s = summary(channels.find((c) => c.id === m.channelId) as StoredChannel, who);
              return { message: toRecord(m, who), channel: { id: s.id, kind: s.kind, name: s.name } };
            });
        },
        () => {
          if (channelId) readableChannel(channelId);
          return [];
        },
      ),

    auditExport: () => mockWrite(() => undefined),
    files: (channelId, kind, before) =>
      mockRead(() => {
        const who = viewer();
        readableChannel(channelId, who);
        const beforeMs = before ? Date.parse(before) : Number.POSITIVE_INFINITY;
        const items = state.messages
          .filter((m) => {
            if (m.channelId !== channelId || m.deletedAt || m.kind !== "message" || !seesMessage(m, who)) return false;
            if (Date.parse(m.createdAt) >= beforeMs) return false;
            return kind === "images" ? m.attachments.some((a) => a.mimeType.startsWith("image/"))
              : kind === "documents" ? m.attachments.some((a) => !a.mimeType.startsWith("image/"))
              : /https?:\/\//.test(m.text);
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 50)
          .map((m) => toRecord(m, who));
        const last = items[items.length - 1];
        return { items, nextBefore: items.length >= 50 && last ? last.createdAt : null };
      }),

    createChannel: (input) =>
      mockWrite(() => {
        const who = viewer();
        if (!hasLevel("admin", who)) throw new ApiError("forbidden", "Only Admins and Superadmins create channels.", 403);
        const name = input.name.trim().toLowerCase();
        const problem = channelNameProblem(name);
        if (problem) invalid(problem, { field: "name" });
        if (state.channels.some((c) => c.kind !== "dm" && c.name === name)) conflict(`#${name} already exists. Pick another name.`);
        const memberIds = [...new Set([who.id, ...input.memberIds])];
        for (const id of memberIds) {
          const p = personById(id);
          if (!p || p.status !== "active") invalid("One of the people you picked cannot be added.", { field: "memberIds" });
        }
        const channel: StoredChannel = {
          id: newId("ch"),
          kind: input.private ? "private" : "company",
          name,
          topic: input.topic?.trim() || null,
          projectId: null,
          entityId: null,
          memberIds: input.private ? memberIds : null,
          archived: false,
          postLevel: "member",
          createdAt: new Date().toISOString(),
        };
        state.channels.push(channel);
        state.messages.push({
          id: newId("msg"),
          channelId: channel.id,
          threadRootId: null,
          alsoInChannel: false,
          kind: "system",
          systemEvent: "created",
          authorId: null,
          text: `${who.name} created #${name}`,
          attachments: [],
          media: null,
          reactions: [],
          pinned: false,
          createdAt: stamp(),
          editedAt: null,
          deletedAt: null,
        });
        return summary(channel, who);
      }),

    startDm: (personIds) =>
      mockWrite(() => {
        const who = viewer();
        const others = [...new Set(personIds)].filter((id) => id !== who.id);
        if (others.length === 0) invalid("Pick at least one person.");
        if (others.length > 8) invalid("A group message can have up to 9 people. Make a channel for more.");
        for (const id of others) {
          const p = personById(id);
          if (!p || p.status !== "active") invalid("One of the people you picked cannot get messages.");
        }
        const wanted = [who.id, ...others].sort().join(",");
        const existing = state.channels.find((c) => c.kind === "dm" && [...(c.memberIds ?? [])].sort().join(",") === wanted);
        if (existing) return summary(existing, who);
        const channel: StoredChannel = {
          id: newId("dm"),
          kind: "dm",
          name: "",
          topic: null,
          projectId: null,
          entityId: null,
          memberIds: [who.id, ...others],
          archived: false,
          postLevel: "member",
          createdAt: new Date().toISOString(),
        };
        state.channels.push(channel);
        return summary(channel, who);
      }),

    mute: (channelId, muted) =>
      mockWrite(() => {
        const who = viewer();
        const channel = readableChannel(channelId, who);
        if (muted) state.muted.add(key(who.id, channelId));
        else state.muted.delete(key(who.id, channelId));
        state.notifyMentions.delete(key(who.id, channelId));
        return summary(channel, who);
      }),

    setNotifyLevel: (channelId, level) =>
      mockWrite(() => {
        const who = viewer();
        const channel = readableChannel(channelId, who);
        const k = key(who.id, channelId);
        state.muted[level === "nothing" ? "add" : "delete"](k);
        state.notifyMentions[level === "mentions" ? "add" : "delete"](k);
        return summary(channel, who);
      }),

    deleteChannel: (channelId) =>
      mockWrite(() => {
        const who = viewer();
        if (who.level !== "superadmin") throw new ApiError("forbidden", "Only Superadmins delete channels.", 403);
        const channel = readableChannel(channelId, who);
        if (channel.kind === "project") invalid("A project channel goes with its project. Archive the channel, or archive or delete the project.");
        if (channel.kind === "dm") invalid("Direct messages cannot be deleted.");
        state.channels = state.channels.filter((c) => c.id !== channelId);
        state.messages = state.messages.filter((m) => m.channelId !== channelId);
        recordAudit({ actor: { id: who.id, name: who.name, role: who.role, avatarUrl: who.avatarUrl }, action: "chat.channel_deleted", target: { type: "conversation", id: channelId, label: `#${channel.name}` }, details: `Deleted #${channel.name}. It is gone for everyone.` });
      }),

    setArchived: (channelId, archived) =>
      mockWrite(() => {
        const who = viewer();
        if (who.level !== "superadmin") throw new ApiError("forbidden", "Only Superadmins archive and restore channels.", 403);
        const channel = readableChannel(channelId, who);
        if (channel.kind === "dm") invalid("Direct messages cannot be archived.");
        if (channel.archived === archived) return summary(channel, who);
        channel.archived = archived;
        recordAudit({
          actor: { id: who.id, name: who.name, role: who.role, avatarUrl: who.avatarUrl },
          action: archived ? "chat.channel_archived" : "chat.channel_restored",
          target: { type: "conversation", id: channel.id, label: `#${channel.name}` },
          details: archived ? "Read-only now. Nothing was deleted." : "Members can post again.",
        });
        state.messages.push({
          id: newId("msg"),
          channelId: channel.id,
          threadRootId: null,
          alsoInChannel: false,
          kind: "system",
          systemEvent: archived ? "archived" : "restored",
          authorId: null,
          text: archived ? `${who.name} archived #${channel.name}. It is read-only now.` : `${who.name} restored #${channel.name}`,
          attachments: [],
          media: null,
          reactions: [],
          pinned: false,
          createdAt: stamp(),
          editedAt: null,
          deletedAt: null,
        });
        return summary(channel, who);
      }),

    pin: (messageId, pinned) =>
      mockWrite(() => {
        const who = viewer();
        const message = readableMessage(messageId, who);
        if (message.deletedAt) invalid("This message was deleted.");
        const restriction = postRestriction(readableChannel(message.channelId, who), who);
        if (restriction) throw new ApiError("forbidden", restriction, 403);
        message.pinned = pinned;
        return toRecord(message, who);
      }),

    pinned: (channelId) =>
      mockList(
        () => {
          const who = viewer();
          readableChannel(channelId, who);
          return channelMessages(channelId)
            .filter((m) => m.pinned && !m.deletedAt)
            .reverse()
            .map((m) => toRecord(m, who));
        },
        () => [],
      ),

    clearClutter: (channelId, on) =>
      mockWrite(() => {
        const who = viewer();
        readableChannel(channelId, who);
        if (on) state.clutter.add(key(who.id, channelId));
        else state.clutter.delete(key(who.id, channelId));
        return { clearClutter: on };
      }),

    people: () =>
      mockList(
        () => {
          const who = viewer();
          return activePeople()
            .filter((p) => p.id !== who.id)
            .map(chatPerson)
            .sort((a, b) => a.name.localeCompare(b.name));
        },
        () => [],
      ),

    subscribe: (channelId, onEvent) => {
      // Stands in for the conversation's WebSocket: a few seconds after you open
      // a conversation, someone starts typing and then posts, once per conversation.
      const timers: ReturnType<typeof setTimeout>[] = [];
      const { scenario } = getMockSettings();
      const who = viewer();
      const channel = state.channels.find((c) => c.id === channelId);
      const simKey = key(who.id, channelId);
      if (scenario !== "normal" || !channel || channel.archived || !canRead(channel, who) || state.simulated.has(simKey)) {
        return () => undefined;
      }
      const sender = simulatedSender(channel, who);
      if (!sender) return () => undefined;
      const [person, text] = sender;
      const typist = chatPerson(person);
      timers.push(
        setTimeout(() => {
          if (!channel.archived) onEvent({ type: "typing", person: typist, typing: true });
        }, 2500),
      );
      timers.push(
        setTimeout(() => {
          // Archived while it was open: nobody can post, so the simulated reply does not arrive.
          if (channel.archived) {
            onEvent({ type: "typing", person: typist, typing: false });
            return;
          }
          state.simulated.add(simKey);
          const message: StoredMessage = {
            id: newId("msg"),
            channelId,
            threadRootId: null,
            alsoInChannel: false,
            kind: "message",
            systemEvent: null,
            authorId: person.id,
            text,
            attachments: [],
            media: null,
            reactions: [],
            pinned: false,
            createdAt: stamp(),
            editedAt: null,
            deletedAt: null,
          };
          state.messages.push(message);
          onEvent({ type: "typing", person: typist, typing: false });
          state.seen.set(key(person.id, channelId), message.createdAt);
          onEvent({ type: "message", message: toRecord(message, viewer()) });
        }, 6000),
      );
      // Then the others read it, one after another: their avatars move down.
      memberIdsOf(channel)
        .filter((id) => id !== who.id && id !== person.id)
        .slice(0, 4)
        .forEach((id, i) =>
          timers.push(
            setTimeout(() => {
              if (channel.archived) return;
              const at = stamp();
              state.seen.set(key(id, channelId), at);
              onEvent({ type: "read", personId: id, at, threadRootId: null });
            }, 7500 + i * 900),
          ),
        );
      return () => timers.forEach(clearTimeout);
    },
  };
}

// ---------- HTTP ----------

const conv = (id: string) => `/v1/conversations/${encodeURIComponent(id)}`;
const msg = (id: string) => `/v1/messages/${encodeURIComponent(id)}`;

export function httpChatApi(http: Http): ChatApi {
  return {
    unreadCount: () => http.get<{ count: number }>("/v1/conversations/unread-count").then((r) => r.count),
    channels: () => http.get<ChannelGroups>("/v1/conversations"),
    createCategory: (name) => http.post<ChatCategory>("/v1/chat/categories", { name }),
    renameCategory: (id, name) => http.patch<ChatCategory>(`/v1/chat/categories/${encodeURIComponent(id)}`, { name }),
    deleteCategory: async (id) => {
      await http.delete(`/v1/chat/categories/${encodeURIComponent(id)}`);
    },
    orderCategories: async (ids) => {
      await http.put("/v1/chat/categories/order", { ids });
    },
    placeInCategory: async (id, placement) => {
      await http.put(`/v1/chat/categories/${encodeURIComponent(id)}/channels`, placement);
    },
    channel: (channelId) => http.get<ChannelDetail>(conv(channelId)),
    messages: (channelId, options = {}) => http.get<ChatMessagePage>(`${conv(channelId)}/messages${qs({ before: options.before })}`),
    send: async (channelId, input) => {
      const files = (input.attachments ?? []).map((a) => a.file);
      const attachments = input.attachments?.map(({ file: _file, ...a }) => a);
      const body = attachments ? { ...input, attachments } : input;
      const { uploads, ...record } = await http.post<ChatMessageRecord & { uploads?: { fileId: string; uploadUrl: string }[] }>(`${conv(channelId)}/messages`, body);
      // The message is saved first; its bytes go to the signed URLs the server returned, in the order sent.
      const results = await Promise.allSettled((uploads ?? []).map((u, i) => (files[i] ? http.putBlob(u.uploadUrl, files[i]) : Promise.resolve())));
      if (results.some((r) => r.status === "rejected")) {
        throw new ApiError("network_error", "Your message was sent, but a file did not upload. Send the file again.", 0);
      }
      return record;
    },
    gifs: (options) => httpGifs(http, options),
    edit: (messageId, text) => http.patch<ChatMessageRecord>(msg(messageId), { text }),
    delete: (messageId) => http.delete<ChatMessageRecord>(msg(messageId)),
    restore: (messageId) => http.post<ChatMessageRecord>(`${msg(messageId)}/restore`),
    react: (messageId, emoji) => http.post<ChatMessageRecord>(`${msg(messageId)}/reactions`, { emoji }),
    vote: (messageId, options) => http.post<ChatMessageRecord>(`${msg(messageId)}/poll-votes`, { options }),
    closePoll: (messageId) => http.post<ChatMessageRecord>(`${msg(messageId)}/poll/close`),
    thread: (rootId) => http.get<ChatThread>(`${msg(rootId)}/thread`),
    markRead: (channelId) => http.post<void>(`${conv(channelId)}/read`),
    markThreadRead: (rootId) => http.post<void>(`${msg(rootId)}/thread/read`),
    createReminder: (input) => http.post<ChatReminder>("/v1/chat/reminders", input),
    reminders: () => http.get<ChatReminder[]>("/v1/chat/reminders"),
    schedule: (channelId, input) => http.post<ChatScheduledMessage>(`/v1/conversations/${encodeURIComponent(channelId)}/scheduled`, input),
    scheduled: () => http.get<ChatScheduledMessage[]>("/v1/chat/scheduled"),
    groups: () => http.get<ChatUserGroup[]>("/v1/chat/groups"),
    createGroup: (input) => http.post<ChatUserGroup>("/v1/chat/groups", input),
    updateGroup: (id, input) => http.patch<ChatUserGroup>(`/v1/chat/groups/${encodeURIComponent(id)}`, input),
    deleteGroup: async (id) => {
      await http.delete(`/v1/chat/groups/${encodeURIComponent(id)}`);
    },
    linkPreview: (url) =>
      http.get<ChatLinkPreview>(`/v1/chat/link-preview${qs({ url })}`).catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }),
    cardLinks: (refs) => (refs.length ? http.get<ChatCardLink[]>(`/v1/cards/lookup${qs({ refs: refs.join(",") })}`) : Promise.resolve([])),
    cancelScheduled: async (id) => {
      await http.delete(`/v1/chat/scheduled/${encodeURIComponent(id)}`);
    },
    cancelReminder: async (id) => {
      await http.delete(`/v1/chat/reminders/${encodeURIComponent(id)}`);
    },
    markUnread: (messageId) => http.post<{ unreadCount: number }>(`${msg(messageId)}/unread`),
    setSaved: async (messageId, saved) => {
      if (saved) await http.put(`${msg(messageId)}/saved`);
      else await http.delete(`${msg(messageId)}/saved`);
    },
    savedIds: () => http.get<string[]>("/v1/chat/saved/ids"),
    saved: (before) => http.get<Page<ChatSavedMessage>>(`/v1/chat/saved${qs({ before })}`),
    search: ({ q, channelId }) =>
      http.get<ChatSearchHit[]>(channelId ? `${conv(channelId)}/search${qs({ q })}` : `/v1/conversations/search${qs({ q })}`),
    auditExport: async (channelId, input) => {
      await http.post(`${conv(channelId)}/export-audit`, input);
    },
    files: (channelId, kind, before) => http.get<ChatFilesPage>(`${conv(channelId)}/files${qs({ type: kind, before })}`),
    createChannel: (input) => http.post<ChannelSummary>("/v1/conversations", { kind: "channel", ...input }),
    startDm: (personIds) => http.post<ChannelSummary>("/v1/conversations", { kind: "dm", personIds }),
    mute: (channelId, muted) => http.patch<ChannelSummary>(`${conv(channelId)}/me`, { muted }),
    setNotifyLevel: (channelId, level) => http.patch<ChannelSummary>(`${conv(channelId)}/me`, { notifyLevel: level }),
    setArchived: (channelId, archived) => http.post<ChannelSummary>(`${conv(channelId)}/${archived ? "archive" : "restore"}`),
    deleteChannel: async (channelId) => {
      await http.delete(conv(channelId));
    },
    pin: (messageId, pinned) =>
      pinned ? http.post<ChatMessageRecord>(`${msg(messageId)}/pin`) : http.delete<ChatMessageRecord>(`${msg(messageId)}/pin`),
    pinned: (channelId) => http.get<ChatMessageRecord[]>(`${conv(channelId)}/pins`),
    clearClutter: (channelId, on) => http.patch<{ clearClutter: boolean }>(`${conv(channelId)}/me`, { clearClutter: on }),
    people: () => http.get<ChatPerson[]>("/v1/conversations/people"),
    // The live connection is the conversation's Durable Object WebSocket (GET /ws/conversations/:id).
    subscribe: (channelId, onEvent) => openConversationSocket(http.baseUrl, channelId, onEvent),
  };
}

/**
 * Opens the conversation's WebSocket and keeps it open: reconnects with
 * backoff (1 s doubling to 30 s) after a drop, and stops for good when the
 * returned function is called. Messages are ChatEvent JSON; anything else is ignored.
 */
export function openConversationSocket(
  baseUrl: string,
  channelId: string,
  onEvent: (event: ChatEvent) => void,
  createSocket: (url: string) => WebSocket = (url) => new WebSocket(url),
): () => void {
  // WebSockets live at the origin's /ws/*, beside the base URL's /api (docs/07-api).
  const url = new URL(`/ws/conversations/${encodeURIComponent(channelId)}`, new URL(baseUrl).origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  let socket: WebSocket | null = null;
  let stopped = false;
  let retryMs = 1000;
  let opened = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    if (stopped || typeof WebSocket === "undefined") return;
    socket = createSocket(url.toString());
    // Handler properties typed locally: Workers type checks this file too, and its WebSocket has no on* fields.
    const live = socket as unknown as {
      onopen: (() => void) | null;
      onmessage: ((message: { data: unknown }) => void) | null;
      onclose: (() => void) | null;
    };
    live.onopen = () => {
      retryMs = 1000;
      if (opened) onEvent({ type: "reconnected" });
      opened = true;
    };
    live.onmessage = (message) => {
      try {
        const event = JSON.parse(String(message.data)) as ChatEvent;
        if (event && typeof event === "object" && "type" in event) onEvent(event);
      } catch {
        // Not a chat event; ignore.
      }
    };
    live.onclose = () => {
      if (stopped) return;
      timer = setTimeout(connect, retryMs);
      retryMs = Math.min(retryMs * 2, 30_000);
    };
  };

  connect();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    socket?.close();
  };
}
