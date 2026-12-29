import { describe, expect, it } from "vitest";
import type { ChannelSummary, ChatMessageRecord } from "@big-brain/types";
import {
  adjacentChannel,
  buildTimeline,
  channelTitle,
  chatHref,
  clutterLabel,
  DELETED_TEXT,
  filterChannels,
  mergeRecords,
  patchChannel,
  splitHighlight,
  pendingToView,
  replyToOf,
  withFreshReplies,
  toViewMessage,
  type ViewMessage,
} from "./chat-view";
import { searchEmoji } from "./emoji";

const role = { id: "r", name: "Software Developer", color: "#7e22ce", defaultLevel: "member" as const };
const misbah = { id: "usr_misbah", name: "Misbah Khan", role, handle: "Misbah", presence: "online" as const };
const farhan = { id: "usr_farhan", name: "Farhan Mahmud", role, handle: "Farhan", presence: "online" as const };

function record(id: string, createdAt: string, extra: Partial<ChatMessageRecord> = {}): ChatMessageRecord {
  return {
    id,
    channelId: "ch",
    threadRootId: null,
    alsoInChannel: false,
    replyTo: null,
    kind: "message",
    systemEvent: null,
    author: farhan,
    bot: false,
    text: `Message ${id}`,
    mentions: [],
    mentionsEveryone: false,
    attachments: [],
    media: null,
    reactions: [],
    replyCount: 0,
    lastReplyAt: null,
    pinned: false,
    clutter: false,
    createdAt,
    editedAt: null,
    deletedAt: null,
    seenCount: null,
    secretTo: null,
    urgent: false,
    ...extra,
  };
}

const view = (r: ChatMessageRecord): ViewMessage => toViewMessage(r, "usr_misbah");
const sameAuthor = (prev: { author?: { id: string } } | undefined, next: { author?: { id: string } }) =>
  Boolean(prev && prev.author?.id === next.author?.id);

function channel(id: string, name: string, kind: ChannelSummary["kind"] = "company", peopleNames: string[] = []): ChannelSummary {
  return {
    id,
    kind,
    name,
    topic: null,
    projectId: null,
    entityId: null,
    people: peopleNames.map((n, i) => ({ ...farhan, id: `p${i}`, name: n })),
    memberCount: 2,
    unreadCount: 0,
    mentioned: false,
    muted: false,
    notifyLevel: "mentions",
    archived: false,
    canArchive: false,
    canDelete: false,
    canPost: true,
    postRestriction: null,
    lastMessageAt: null,
    categoryId: null,
    position: 0,
  };
}

describe("channel helpers", () => {
  it("names channels with # and DMs by people", () => {
    expect(channelTitle({ kind: "project", name: "scriptor" })).toBe("#scriptor");
    expect(channelTitle({ kind: "dm", name: "Farhan Mahmud" })).toBe("Farhan Mahmud");
  });

  it("moves to the next and previous channel, wrapping around", () => {
    const order = ["a", "b", "c"];
    expect(adjacentChannel(order, "a", 1)).toBe("b");
    expect(adjacentChannel(order, "c", 1)).toBe("a");
    expect(adjacentChannel(order, "a", -1)).toBe("c");
    expect(adjacentChannel(order, null, -1)).toBe("c");
    expect(adjacentChannel([], "a", 1)).toBeNull();
  });

  it("filters channels by name and DMs by people", () => {
    const groups = {
      projects: [channel("1", "scriptor", "project")],
      company: [channel("2", "general")],
      private: [],
      direct: [channel("3", "Nadia Karim", "dm", ["Nadia Karim"])],
    };
    expect(filterChannels(groups, "#scr").projects).toHaveLength(1);
    expect(filterChannels(groups, "nadia").direct).toHaveLength(1);
    expect(filterChannels(groups, "nadia").company).toHaveLength(0);
    expect(filterChannels(groups, "  ")).toBe(groups);
  });

  it("patches one channel in place", () => {
    const groups = { projects: [channel("1", "scriptor", "project")], company: [channel("2", "general")], private: [], direct: [] };
    const next = patchChannel(groups, { id: "2", muted: true });
    expect(next.company[0]?.muted).toBe(true);
    expect(next.projects[0]?.muted).toBe(false);
  });

  it("builds chat links", () => {
    expect(chatHref("ch_1")).toBe("/chat/?c=ch_1");
    expect(chatHref("ch_1", { thread: "m1", message: "m2" })).toBe("/chat/?c=ch_1&t=m1&m=m2");
    expect(chatHref(null)).toBe("/chat/");
  });
});

describe("toViewMessage", () => {
  it("shows deleted messages as deleted, without tools state", () => {
    const v = view(record("m1", "2026-11-18T04:00:00Z", { deletedAt: "2026-11-18T04:01:00Z", author: misbah, text: "" }));
    expect(v.deleted).toBe(true);
    expect(v.data.text).toBe(DELETED_TEXT);
    expect(v.data.status).toBeUndefined();
  });

  it("marks your own messages sent or seen", () => {
    expect(view(record("m1", "2026-11-18T04:00:00Z", { author: misbah, seenCount: 0 })).data.status).toBe("sent");
    expect(view(record("m1", "2026-11-18T04:00:00Z", { author: misbah, seenCount: 3 })).data.status).toBe("seen");
    expect(view(record("m1", "2026-11-18T04:00:00Z")).data.status).toBeUndefined();
  });

  it("describes GIFs and sounds in words", () => {
    expect(view(record("m1", "2026-11-18T04:00:00Z", { text: "", media: { kind: "gif", title: "Thumbs up" } })).data.text).toBe("GIF: Thumbs up");
  });

  it("keeps a clip message text as sent and shows the pending clip title", () => {
    const clip = record("m1", "2026-11-18T04:00:00Z", { text: "", media: { kind: "clip", title: "I will be back", clipId: "clp_1", durationMs: 4000 } });
    expect(view(clip).data.text).toBe("");
    expect(view(clip).clutter).toBe(false);
    const pending = pendingToView({ clientId: "c1", text: "", attachments: [], createdAt: "2026-11-18T04:00:00Z", status: "sending", clip: { id: "clp_1", title: "I will be back", durationMs: 4000 } }, misbah);
    expect(pending.data.text).toBe("Clip: I will be back");
  });

  it("lets @everyone render as a mention", () => {
    const v = view(record("m1", "2026-11-18T04:00:00Z", { mentionsEveryone: true }));
    expect(v.data.mentions?.some((m) => m.handle === "everyone")).toBe(true);
  });
});

describe("buildTimeline deleted messages", () => {
  it("drops a deleted message, but keeps one that still has replies", () => {
    const gone = view(record("m1", "2026-11-20T04:00:00.000Z", { deletedAt: "2026-11-20T05:00:00.000Z" }));
    const root = view(record("m2", "2026-11-20T04:10:00.000Z", { deletedAt: "2026-11-20T05:00:00.000Z", replyCount: 2 }));
    const keep = view(record("m3", "2026-11-20T04:20:00.000Z"));
    const keys = buildTimeline([gone, root, keep], { viewerId: "usr_misbah", group: sameAuthor })
      .filter((e) => e.type === "message")
      .map((e) => e.key);
    expect(keys).toEqual(["m2", "m3"]);
  });
});

describe("buildTimeline", () => {
  const messages = [
    record("a", "2026-11-17T04:00:00Z"),
    record("b", "2026-11-18T04:00:00Z"),
    record("c", "2026-11-18T04:01:00Z"),
    record("d", "2026-11-18T04:02:00Z", { clutter: true, kind: "system", author: null }),
    record("e", "2026-11-18T04:03:00Z", { clutter: true, text: "👍" }),
    record("f", "2026-11-18T04:04:00Z"),
  ].map(view);

  it("adds day lines and groups follow-on messages", () => {
    const t = buildTimeline(messages, { viewerId: "usr_misbah", group: sameAuthor });
    expect(t.map((e) => e.type)).toEqual(["day", "message", "day", "message", "message", "message", "message", "message"]);
    const c = t.find((e) => e.type === "message" && e.key === "c");
    expect(c && c.type === "message" && c.grouped).toBe(true);
    const b = t.find((e) => e.type === "message" && e.key === "b");
    expect(b && b.type === "message" && b.grouped).toBe(false);
  });

  it("puts the new messages line before the first unread message from someone else", () => {
    const t = buildTimeline(messages, { viewerId: "usr_misbah", lastReadAt: "2026-11-18T04:00:30Z", group: sameAuthor });
    const at = t.findIndex((e) => e.type === "new");
    expect(t[at + 1]?.key).toBe("c");
    const c = t[at + 1];
    expect(c?.type === "message" && c.grouped).toBe(false);
  });

  it("collapses a run of clutter into one line, and shows it again when expanded", () => {
    const hidden = buildTimeline(messages, { viewerId: "usr_misbah", clearClutter: true, group: sameAuthor });
    const line = hidden.find((e) => e.type === "clutter");
    expect(line).toMatchObject({ count: 2, expanded: false });
    expect(hidden.some((e) => e.key === "d" || e.key === "e")).toBe(false);
    const open = buildTimeline(messages, {
      viewerId: "usr_misbah",
      clearClutter: true,
      expanded: new Set([line!.key]),
      group: sameAuthor,
    });
    expect(open.some((e) => e.key === "d")).toBe(true);
    expect(clutterLabel(2)).toBe("2 messages hidden");
  });
});

describe("other helpers", () => {
  it("splits text around search matches", () => {
    expect(splitHighlight("Export to PDF, export again", "export")).toEqual([
      { text: "Export", match: true },
      { text: " to PDF, ", match: false },
      { text: "export", match: true },
      { text: " again", match: false },
    ]);
    expect(splitHighlight("abc", "")).toEqual([{ text: "abc", match: false }]);
  });

  it("merges records by id in time order", () => {
    const a = record("a", "2026-11-18T04:00:00Z");
    const b = record("b", "2026-11-18T04:01:00Z");
    const a2 = { ...a, text: "edited" };
    expect(mergeRecords([b, a], [a2]).map((m) => [m.id, m.text])).toEqual([
      ["a", "edited"],
      ["b", "Message b"],
    ]);
  });

  it("finds emoji by name and keyword", () => {
    expect(searchEmoji("cha")[0]?.char).toBe("☕");
    expect(searchEmoji("thu")[0]?.char).toBe("👍");
    expect(searchEmoji("zzz")).toEqual([]);
  });
});

describe("replies to a message", () => {
  const original = record("m1", "2026-11-18T04:00:00.000Z", { text: "**Lunch** at 1?" });
  const reply = record("m2", "2026-11-18T04:01:00.000Z", { author: misbah, replyTo: replyToOf(original) });

  it("names the person, or You, and shows one plain line", () => {
    expect(view(reply).data.replyTo).toEqual({ id: "m1", name: "Farhan Mahmud", text: "Lunch at 1?", deleted: false });
    expect(toViewMessage(reply, "usr_farhan").data.replyTo?.name).toBe("You");
  });

  it("follows an edit or a delete of the original while both are loaded", () => {
    const edited = withFreshReplies([{ ...original, text: "Lunch at 2?" }, reply]);
    expect(edited[1]?.replyTo?.text).toBe("Lunch at 2?");
    const deleted = withFreshReplies([{ ...original, text: "", deletedAt: "2026-11-18T05:00:00.000Z" }, reply]);
    expect(deleted[1]?.replyTo).toMatchObject({ text: "", deleted: true });
    expect(withFreshReplies([reply])[0]?.replyTo?.text).toBe("Lunch at 1?");
  });
});
