import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelGroups, ChatEvent } from "@big-brain/types";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { channelNameProblem, handleFor, isEmojiOnly, parseMentions, resetMockChat } from "./chat";

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });
const ids = (groups: ChannelGroups) => [...groups.projects, ...groups.company, ...groups.private, ...groups.direct].map((c) => c.id);

beforeEach(() => {
  resetMockChat();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => {
  resetMockSettings();
  vi.useRealTimers();
});

describe("chat helpers", () => {
  it("uses the first name without a title as the mention handle", () => {
    expect(handleFor("Dr Monir Uddin")).toBe("Monir");
    expect(handleFor("Misbah Khan")).toBe("Misbah");
  });

  it("finds mentions of known people and @everyone", () => {
    const people = [
      { id: "a", name: "Nadia Karim" },
      { id: "b", name: "Farhan Mahmud" },
    ];
    expect(parseMentions("@Nadia and @farhan, see this", people)).toEqual({ ids: ["a", "b"], everyone: false });
    expect(parseMentions("Hello @everyone.", people)).toEqual({ ids: [], everyone: true });
    expect(parseMentions("mail me at nadia@big-matrix.com", people).ids).toEqual([]);
    expect(parseMentions("@Someone", people).ids).toEqual([]);
  });

  it("tells emoji-only messages apart", () => {
    expect(isEmojiOnly("👍")).toBe(true);
    expect(isEmojiOnly("☕ ☕")).toBe(true);
    expect(isEmojiOnly("👍🏽")).toBe(true);
    expect(isEmojiOnly("Sure 👍")).toBe(false);
    expect(isEmojiOnly("123")).toBe(false);
    expect(isEmojiOnly("")).toBe(false);
  });

  it("checks channel names", () => {
    expect(channelNameProblem("lab-hiring")).toBeNull();
    expect(channelNameProblem("Lab Hiring")).toMatch(/lowercase/);
    expect(channelNameProblem("a")).toMatch(/at least 2/);
  });
});

describe("chat access (mock)", () => {
  it("shows members only their project channels", async () => {
    const list = ids(await api.chat.channels());
    expect(list).toContain("ch_scriptor");
    expect(list).toContain("ch_ledger");
    expect(list).not.toContain("ch_monsoon");
    await expect(api.chat.messages("ch_monsoon")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("shows Admins and Superadmins every project channel", async () => {
    as("usr_farhan");
    expect(ids(await api.chat.channels())).toContain("ch_monsoon");
    await expect(api.chat.messages("ch_monsoon")).resolves.toBeTruthy();
  });

  it("keeps private channels and DMs to their members, Superadmins included", async () => {
    as("usr_tanvir");
    const list = ids(await api.chat.channels());
    expect(list).toContain("ch_leads");
    expect(list).not.toContain("ch_lab_hiring");
    expect(list).not.toContain("dm_farhan_misbah");
    await expect(api.chat.messages("ch_lab_hiring")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.messages("dm_farhan_misbah")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.channel("dm_farhan_misbah")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.send("dm_farhan_misbah", { text: "hi" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.search({ q: "safari" })).resolves.toSatisfy((hits: { channel: { id: string } }[]) =>
      hits.every((h) => h.channel.id !== "dm_farhan_misbah"),
    );
  });

  it("does not let anyone outside a DM read its thread, react or pin", async () => {
    const page = await api.chat.messages("dm_farhan_misbah");
    const first = page.items[0]!;
    as("usr_nadia");
    await expect(api.chat.thread(first.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.react(first.id, "👍")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.pin(first.id, true)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets only Admins and Superadmins post in #announcements", async () => {
    const channel = await api.chat.channel("ch_announcements");
    expect(channel.canPost).toBe(false);
    expect(channel.postRestriction).toMatch(/Only Admins/);
    await expect(api.chat.send("ch_announcements", { text: "Hello" })).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan");
    await expect(api.chat.send("ch_announcements", { text: "Hello" })).resolves.toMatchObject({ text: "Hello" });
  });

  it("keeps archived channels read only", async () => {
    as("usr_imran");
    const channel = await api.chat.channel("ch_website");
    expect(channel.archived).toBe(true);
    await expect(api.chat.send("ch_website", { text: "Hello" })).rejects.toMatchObject({ code: "forbidden" });
    const [first] = (await api.chat.messages("ch_website")).items;
    await expect(api.chat.react(first!.id, "👍")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets members react in #announcements but not pin there", async () => {
    const [first] = (await api.chat.messages("ch_announcements")).items;
    await expect(api.chat.react(first!.id, "👍")).resolves.toMatchObject({ reactions: expect.any(Array) });
    await expect(api.chat.pin(first!.id, false)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets only Admins and Superadmins create channels", async () => {
    expect((await api.chat.channels()).canCreateChannel).toBe(false);
    await expect(api.chat.createChannel({ name: "tea", private: false, memberIds: [] })).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan");
    const made = await api.chat.createChannel({ name: "release-train", private: true, memberIds: ["usr_misbah"] });
    expect(made.kind).toBe("private");
    await expect(api.chat.createChannel({ name: "release-train", private: false, memberIds: [] })).rejects.toMatchObject({ code: "conflict" });
    as("usr_nadia");
    await expect(api.chat.messages(made.id)).rejects.toMatchObject({ code: "forbidden" });
    as("usr_misbah");
    await expect(api.chat.messages(made.id)).resolves.toBeTruthy();
  });

  it("returns 404 for a conversation that does not exist", async () => {
    await expect(api.chat.channel("ch_nope")).rejects.toMatchObject({ code: "not_found" });
  });

  it("lets only Superadmins delete company and private channels, and archive project channels", async () => {
    as("usr_farhan");
    expect((await api.chat.channel("ch_general")).canDelete).toBe(false);
    await expect(api.chat.deleteChannel("ch_general")).rejects.toMatchObject({ code: "forbidden" });
    as("usr_tanvir");
    expect((await api.chat.channel("ch_general")).canDelete).toBe(true);
    expect((await api.chat.channel("ch_scriptor")).canDelete).toBe(false);
    await expect(api.chat.deleteChannel("ch_scriptor")).rejects.toMatchObject({ status: 400 });
    await api.chat.deleteChannel("ch_general");
    expect(ids(await api.chat.channels())).not.toContain("ch_general");
    await expect(api.chat.channel("ch_general")).rejects.toMatchObject({ code: "not_found" });
    await expect(api.chat.setArchived("ch_scriptor", true)).resolves.toMatchObject({ archived: true, canArchive: true });
  });
});

describe("chat messages (mock)", () => {
  it("pages history oldest first, with a cursor for older messages", async () => {
    const first = await api.chat.messages("ch_scriptor");
    expect(first.items.length).toBe(20);
    expect(first.nextCursor).not.toBeNull();
    const times = first.items.map((m) => m.createdAt);
    expect([...times].sort()).toEqual(times);
    const older = await api.chat.messages("ch_scriptor", { before: first.nextCursor! });
    expect(older.items.at(-1)!.createdAt <= first.items[0]!.createdAt).toBe(true);
    expect(new Set([...older.items, ...first.items].map((m) => m.id)).size).toBe(older.items.length + first.items.length);
  });

  it("counts unread and mentions, and clears them on markRead", async () => {
    const groups = await api.chat.channels();
    const scriptor = groups.projects.find((c) => c.id === "ch_scriptor")!;
    expect(scriptor.unreadCount).toBeGreaterThan(0);
    expect(scriptor.mentioned).toBe(true);
    const before = await api.chat.unreadCount();
    await api.chat.markRead("ch_scriptor");
    const after = (await api.chat.channels()).projects.find((c) => c.id === "ch_scriptor")!;
    expect(after.unreadCount).toBe(0);
    expect(after.mentioned).toBe(false);
    await expect(api.chat.unreadCount()).resolves.toBe(before - scriptor.unreadCount);
  });

  it("leaves muted conversations out of the badge", async () => {
    const before = await api.chat.unreadCount();
    const general = (await api.chat.channels()).company.find((c) => c.id === "ch_general")!;
    expect(general.unreadCount).toBeGreaterThan(0);
    await api.chat.mute("ch_general", true);
    await expect(api.chat.unreadCount()).resolves.toBe(before - general.unreadCount);
  });

  it("sends, edits, soft-deletes and restores your own message", async () => {
    const sent = await api.chat.send("ch_scriptor", { text: "Checked Safari, @Farhan all good" });
    expect(sent.mentions.map((m) => m.id)).toEqual(["usr_farhan"]);
    const edited = await api.chat.edit(sent.id, "Checked Safari and Firefox");
    expect(edited.editedAt).not.toBeNull();
    const deleted = await api.chat.delete(sent.id);
    expect(deleted.deletedAt).not.toBeNull();
    expect(deleted.text).toBe("");
    const page = await api.chat.messages("ch_scriptor");
    expect(page.items.find((m) => m.id === sent.id)?.deletedAt).not.toBeNull();
    const restored = await api.chat.restore(sent.id);
    expect(restored.text).toBe("Checked Safari and Firefox");
  });

  it("does not let you edit or delete someone else's message", async () => {
    const page = await api.chat.messages("ch_scriptor");
    const theirs = page.items.find((m) => m.author?.id === "usr_farhan")!;
    await expect(api.chat.edit(theirs.id, "x")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.delete(theirs.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("toggles reactions", async () => {
    const page = await api.chat.messages("ch_scriptor");
    const target = page.items.at(-1)!;
    const on = await api.chat.react(target.id, "👍");
    expect(on.reactions.find((r) => r.emoji === "👍")).toMatchObject({ mine: true, count: 1 });
    const off = await api.chat.react(target.id, "👍");
    expect(off.reactions.find((r) => r.emoji === "👍")).toBeUndefined();
  });

  it("replies in threads, optionally also in the channel", async () => {
    const page = await api.chat.messages("ch_scriptor");
    const root = page.items.at(-1)!;
    await api.chat.send("ch_scriptor", { text: "Only in the thread", threadRootId: root.id });
    const both = await api.chat.send("ch_scriptor", { text: "In both", threadRootId: root.id, alsoInChannel: true });
    const thread = await api.chat.thread(root.id);
    expect(thread.replies.map((r) => r.text)).toEqual(["Only in the thread", "In both"]);
    expect(thread.root.replyCount).toBe(2);
    const after = await api.chat.messages("ch_scriptor");
    expect(after.items.some((m) => m.text === "Only in the thread")).toBe(false);
    expect(after.items.at(-1)!.id).toBe(both.id);
  });

  it("does not post a retried send twice", async () => {
    const a = await api.chat.send("ch_scriptor", { text: "Once", clientId: "c1" });
    const b = await api.chat.send("ch_scriptor", { text: "Once", clientId: "c1" });
    expect(b.id).toBe(a.id);
  });

  it("pins and lists pinned messages", async () => {
    const page = await api.chat.messages("ch_ledger");
    await api.chat.pin(page.items[0]!.id, true);
    const pinned = await api.chat.pinned("ch_ledger");
    expect(pinned.map((m) => m.id)).toEqual([page.items[0]!.id]);
  });

  it("marks clutter but keeps a hidden message that starts a thread", async () => {
    const page = await api.chat.messages("ch_random");
    expect(page.items.filter((m) => m.kind === "system").every((m) => m.clutter)).toBe(true);
    expect(page.items.find((m) => m.media?.kind === "gif")?.clutter).toBe(true);
    expect(page.items.find((m) => m.text === "☕")?.clutter).toBe(true);
    expect(page.items.find((m) => m.text.startsWith("Lunch order"))?.clutter).toBe(false);
    await expect(api.chat.clearClutter("ch_random", true)).resolves.toEqual({ clearClutter: true });
    expect((await api.chat.channel("ch_random")).clearClutter).toBe(true);
  });

  it("searches only what you may read", async () => {
    const hits = await api.chat.search({ q: "export" });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.message.text.toLowerCase().includes("export"))).toBe(true);
    const inLedger = await api.chat.search({ q: "export", channelId: "ch_ledger" });
    expect(inLedger).toEqual([]);
    await expect(api.chat.search({ q: "x" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("opens an existing DM instead of making a second one", async () => {
    const dm = await api.chat.startDm(["usr_farhan"]);
    expect(dm.id).toBe("dm_farhan_misbah");
    const fresh = await api.chat.startDm(["usr_karim"]);
    expect(fresh.kind).toBe("dm");
    expect(fresh.name).toBe("Abdul Karim");
    expect(ids(await api.chat.channels())).toContain(fresh.id);
  });

  it("returns empty lists in the empty scenario and fails in the error scenario", async () => {
    setMockSettings({ scenario: "empty" });
    const groups = await api.chat.channels();
    expect(ids(groups)).toEqual([]);
    await expect(api.chat.messages("ch_scriptor")).resolves.toEqual({ items: [], nextCursor: null });
    setMockSettings({ scenario: "error" });
    await expect(api.chat.channels()).rejects.toMatchObject({ code: "server_error" });
  });
});

describe("chat live events (mock)", () => {
  it("shows someone typing, then their message, once per conversation", async () => {
    vi.useFakeTimers();
    const events: ChatEvent[] = [];
    const stop = api.chat.subscribe("ch_scriptor", (e) => events.push(e));
    vi.advanceTimersByTime(3000);
    expect(events[0]).toMatchObject({ type: "typing", typing: true });
    vi.advanceTimersByTime(4000);
    expect(events.map((e) => e.type)).toEqual(["typing", "typing", "message"]);
    vi.advanceTimersByTime(4000);
    expect(new Set(events.slice(3).map((e) => e.type))).toEqual(new Set(["read"]));
    stop();
    const again: ChatEvent[] = [];
    api.chat.subscribe("ch_scriptor", (e) => again.push(e))();
    vi.advanceTimersByTime(10_000);
    expect(again).toEqual([]);
  });

  it("stops when unsubscribed and sends nothing for conversations you cannot read", () => {
    vi.useFakeTimers();
    const events: ChatEvent[] = [];
    api.chat.subscribe("ch_general", (e) => events.push(e))();
    api.chat.subscribe("ch_monsoon", (e) => events.push(e));
    vi.advanceTimersByTime(10_000);
    expect(events).toEqual([]);
  });
});

describe("sidebar categories (mock)", () => {
  it("files channels in automatic categories, with every voice channel in the Voice channels group", async () => {
    const g = await api.chat.channels();
    expect(g.canManageCategories).toBe(false);
    expect(g.categories[0]?.id).toBe("cat_info");
    expect(g.categories.map((c) => c.id)).toEqual(["cat_info", "cat_channels", "cat_voice"]);
    const all = [...g.projects, ...g.company, ...g.private, ...g.direct];
    expect(all.find((c) => c.id === "ch_announcements")?.categoryId).toBe("cat_info");
    expect(all.find((c) => c.id === "ch_scriptor")?.categoryId).toBe("cat_channels");
    expect((await api.voice.channels()).every((c) => c.categoryId === "cat_voice")).toBe(true);
    expect(g.categories.at(-1)?.id).toBe("cat_voice");
  });

  it("lets only Admins add, order and fill categories, and deleting one sends channels back", async () => {
    await expect(api.chat.createCategory("Events")).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan");
    const made = await api.chat.createCategory("Events");
    expect((await api.chat.channels()).categories.at(-2)?.id).toBe(made.id);
    await api.chat.orderCategories([made.id, "cat_info"]);
    expect((await api.chat.channels()).categories[0]?.id).toBe(made.id);
    await api.chat.placeInCategory(made.id, { text: ["ch_general"], voice: ["lng_scriptor"] });
    const g = await api.chat.channels();
    expect([...g.company].find((c) => c.id === "ch_general")?.categoryId).toBe(made.id);
    expect((await api.voice.channels()).find((c) => c.id === "lng_scriptor")?.categoryId).toBe(made.id);
    await expect(api.chat.renameCategory("cat_channels", "Science")).rejects.toMatchObject({ code: "invalid_input" });
    await api.chat.deleteCategory(made.id);
    expect((await api.voice.channels()).find((c) => c.id === "lng_scriptor")?.categoryId).toBe("cat_voice");
  });
});
