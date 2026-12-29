import { env, SELF } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { ChannelDetail, ChannelGroups, ChannelSummary, ChatEvent, ChatMessagePage, ChatMessageRecord, ChatSearchHit, ChatThread } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/lib/ids";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { projectConversationArchiveItem, projectConversationId, projectConversationItems, projectConversationMemberItems, sendDirectMessages } from "../src/modules/chat/service";
import { SESSION_COOKIE } from "../src/common/session";
import { call, db, json, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Chat: access (who reads what), sending and editing, reactions, threads, read-only
 * channels, unread counts, search, DMs and channel creation, the exported services,
 * the demo history and the live WebSocket. Messages live in Durable Objects; every
 * call here goes through the Worker and the CONVERSATIONS binding.
 * Tests share one D1 and one set of Durable Objects, so each uses its own texts and
 * compares counts before and after instead of assuming a starting number.
 */

beforeAll(async () => {
  await seedPeople();
  await seedModule(chatSeed);
});

const ids = (list: ChannelSummary[]) => list.map((c) => c.id).sort();
const groups = (as: string) => json<ChannelGroups>("GET", "/api/v1/conversations", { as });
const send = (as: string, channel: string, body: Record<string, unknown>, status = 200) =>
  json<ChatMessageRecord>("POST", `/api/v1/conversations/${channel}/messages`, { as, body, status });
const unreadOf = async (as: string, channel: string) => {
  const g = await groups(as);
  return [...g.projects, ...g.company, ...g.private, ...g.direct].find((c) => c.id === channel);
};

// First in the file: the demo history loads only into a conversation that is still empty.
describe("demo history", () => {
  const demoCall = async (body: Record<string, unknown>) => {
    const stub = env.CONVERSATIONS.get(env.CONVERSATIONS.idFromName("ch_scriptor"));
    const res = await stub.fetch("https://conversation/rpc", {
      method: "POST",
      body: JSON.stringify({ conversationId: "ch_scriptor", viewerId: "usr_misbah", origin: "https://brain.test", demo: true, ...body }),
    });
    return (await res.json()) as ChatMessagePage;
  };

  it("fills an empty conversation from the mock fixtures, with the mock's times, reactions and threads", async () => {
    const page = await demoCall({ op: "messages" });
    expect(page.items).toHaveLength(30);
    expect(page.nextCursor).not.toBeNull();
    const last = page.items.at(-1) as ChatMessageRecord;
    expect(last.text).toContain("@everyone short sync at 4 pm today");
    expect(last.mentionsEveryone).toBe(true);
    expect(last.createdAt).toBe("2026-11-18T04:00:00.000Z");
    const older = await demoCall({ op: "messages", before: page.nextCursor });
    const all = [...older.items, ...page.items];
    const mockups = all.find((m) => m.text.startsWith("Uploaded the export dialog mockups"));
    expect(mockups).toMatchObject({ replyCount: 3, attachments: [{ name: "export-dialog-options.png" }] });
    expect(mockups?.reactions[0]).toMatchObject({ emoji: "👀", count: 2, mine: false });
    expect(all.filter((m) => m.pinned)).toHaveLength(2);
    expect(all.find((m) => m.bot)?.clutter).toBe(true);
    expect(all.some((m) => m.systemEvent === "joined")).toBe(true);
  });
});

describe("sidebar groups", () => {
  it("shows a Member their projects, company channels, private channels and DMs only", async () => {
    const g = await groups("usr_misbah");
    expect(ids(g.projects)).toEqual(["ch_ledger", "ch_scriptor"]);
    expect(ids(g.company)).toEqual(["ch_announcements", "ch_general", "ch_lab_general", "ch_random"]);
    expect(ids(g.private)).toEqual(["ch_devops"]);
    expect(ids(g.direct)).toEqual(["dm_farhan_imran_misbah", "dm_farhan_misbah", "dm_misbah_nadia"]);
    expect(g.canCreateChannel).toBe(false);
  });

  it("shows an Admin every project channel but only the private channels they are in", async () => {
    const g = await groups("usr_farhan");
    expect(g.projects).toHaveLength(5);
    expect(g.projects.at(-1)?.archived).toBe(true);
    expect(ids(g.private)).toEqual(["ch_devops", "ch_leads"]);
    expect(g.canCreateChannel).toBe(true);
  });

  it("gives a Superadmin no extra view of private channels or DMs", async () => {
    const g = await groups("usr_tanvir");
    expect(ids(g.private)).toEqual(["ch_leads"]);
    expect(ids(g.direct)).toEqual(["dm_farhan_tanvir", "dm_monir_tanvir"]);
  });

  it("names a DM after the other people and carries seeded unread, mute and posting rights", async () => {
    const g = await groups("usr_misbah");
    const group = g.direct.find((c) => c.id === "dm_farhan_imran_misbah");
    expect(group?.name).toBe("Farhan Mahmud, Imran Hossain");
    expect(group?.memberCount).toBe(3);
    const scriptor = g.projects.find((c) => c.id === "ch_scriptor");
    expect(scriptor?.unreadCount).toBe(5);
    expect(scriptor?.mentioned).toBe(true);
    expect(g.company.find((c) => c.id === "ch_announcements")).toMatchObject({ canPost: false, postRestriction: "Only Admins and Superadmins post in #announcements." });
    expect((await groups("usr_farhan")).company.find((c) => c.id === "ch_random")?.muted).toBe(true);
  });
});

describe("access", () => {
  it("refuses a Member a private channel, a DM they are not in and a project they are outside", async () => {
    for (const path of ["ch_lab_hiring", "dm_ayesha_nadia", "ch_monsoon"]) {
      expect((await call("GET", `/api/v1/conversations/${path}`, { as: "usr_misbah" })).status).toBe(403);
      expect((await call("GET", `/api/v1/conversations/${path}/messages`, { as: "usr_misbah" })).status).toBe(403);
      expect((await call("POST", `/api/v1/conversations/${path}/messages`, { as: "usr_misbah", body: { text: "hi" } })).status).toBe(403);
    }
  });

  it("refuses a Superadmin a DM or private channel they are not in", async () => {
    for (const path of ["dm_ayesha_nadia", "dm_misbah_nadia", "ch_lab_hiring", "ch_devops"]) {
      expect((await call("GET", `/api/v1/conversations/${path}`, { as: "usr_tanvir" })).status).toBe(403);
      expect((await call("GET", `/api/v1/conversations/${path}/messages`, { as: "usr_tanvir" })).status).toBe(403);
    }
    // The CEO is a Superadmin too, and is in #lab-hiring, but not in this DM or #devops.
    for (const path of ["dm_ayesha_nadia", "ch_devops"]) {
      expect((await call("GET", `/api/v1/conversations/${path}/messages`, { as: "usr_monir" })).status).toBe(403);
    }
  });

  it("lets an Admin read a project channel they are not a member of", async () => {
    const detail = await json<ChannelDetail>("GET", "/api/v1/conversations/ch_monsoon", { as: "usr_farhan" });
    expect(detail.kind).toBe("project");
    expect(detail.members.map((m) => m.id).sort()).toEqual(["usr_ayesha", "usr_nadia", "usr_rafi", "usr_tahmina"]);
  });

  it("answers 404 for an unknown conversation and 401 without a session", async () => {
    expect((await call("GET", "/api/v1/conversations/ch_nope", { as: "usr_misbah" })).status).toBe(404);
    expect((await call("GET", "/api/v1/conversations")).status).toBe(401);
  });

  it("keeps a message of a private conversation out of reach by id", async () => {
    const sent = await send("usr_ayesha", "dm_ayesha_nadia", { text: "private note" });
    expect((await call("PATCH", `/api/v1/messages/${sent.id}`, { as: "usr_tanvir", body: { text: "x" } })).status).toBe(403);
    expect((await call("GET", `/api/v1/messages/${sent.id}/thread`, { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/messages/nodot/thread", { as: "usr_misbah" })).status).toBe(404);
  });
});

describe("sending", () => {
  it("posts a message, mentions people, notifies them and counts it unread for others only", async () => {
    const before = (await unreadOf("usr_farhan", "ch_ledger"))?.unreadCount ?? 0;
    const sent = await send("usr_misbah", "ch_scriptor", { text: "ship it @Farhan", clientId: "c-send-1" });
    expect(sent).toMatchObject({ channelId: "ch_scriptor", text: "ship it @Farhan", threadRootId: null, kind: "message", bot: false });
    expect(sent.id.startsWith("ch_scriptor.")).toBe(true);
    expect(sent.author?.id).toBe("usr_misbah");
    expect(sent.mentions.map((m) => m.id)).toEqual(["usr_farhan"]);

    const page = await json<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_farhan" });
    expect(page.items.at(-1)?.id).toBe(sent.id);
    const note = await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, "usr_farhan"), eq(schema.notifications.kind, "mention"))).all();
    expect(note.some((n) => n.payload.link === "/chat/?c=ch_scriptor")).toBe(true);
    expect((await unreadOf("usr_misbah", "ch_scriptor"))?.unreadCount).toBe(0);
    expect((await unreadOf("usr_farhan", "ch_scriptor"))?.mentioned).toBe(true);
    expect((await unreadOf("usr_farhan", "ch_ledger"))?.unreadCount ?? 0).toBe(before);
  });

  it("returns the first message for a repeated clientId", async () => {
    const first = await send("usr_misbah", "ch_ledger", { text: "once only", clientId: "c-idem" });
    const before = (await unreadOf("usr_rafi", "ch_ledger"))?.unreadCount ?? 0;
    const again = await send("usr_misbah", "ch_ledger", { text: "once only", clientId: "c-idem" });
    expect(again.id).toBe(first.id);
    const page = await json<ChatMessagePage>("GET", "/api/v1/conversations/ch_ledger/messages", { as: "usr_rafi" });
    expect(page.items.filter((m) => m.text === "once only")).toHaveLength(1);
    expect((await unreadOf("usr_rafi", "ch_ledger"))?.unreadCount ?? 0).toBe(before);
  });

  it("checks the text: empty, over 4,000 characters", async () => {
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_misbah", body: { text: "   " } })).status).toBe(400);
    const res = await call("POST", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_misbah", body: { text: "x".repeat(4001) } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain("4,000");
  });

  it("refuses a Member in a read-only channel and lets an Admin post", async () => {
    const res = await call("POST", "/api/v1/conversations/ch_announcements/messages", { as: "usr_misbah", body: { text: "hello" } });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { message: string } }).error.message).toBe("Only Admins and Superadmins post in #announcements.");
    const ok = await send("usr_farhan", "ch_announcements", { text: "Office notice" });
    expect(ok.text).toBe("Office notice");
  });

  it("notifies the other people in a DM and marks emoji-only messages as clutter", async () => {
    const sent = await send("usr_nadia", "dm_misbah_nadia", { text: "hey there" });
    const dms = await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, "usr_misbah"), eq(schema.notifications.kind, "direct_message"))).all();
    expect(dms.length).toBeGreaterThan(0);
    expect(sent.clutter).toBe(false);
    const emoji = await send("usr_nadia", "dm_misbah_nadia", { text: "☕" });
    expect(emoji.clutter).toBe(true);
  });

  it("records attachments with an upload target and lets conversation members read the file", async () => {
    const sent = await json<ChatMessageRecord & { uploads?: { fileId: string; uploadUrl: string }[] }>("POST", "/api/v1/conversations/ch_scriptor/messages", {
      as: "usr_misbah",
      body: { text: "", attachments: [{ name: "plan.pdf", sizeBytes: 1200, mimeType: "application/pdf" }] },
    });
    const fileId = sent.attachments[0]?.id as string;
    expect(sent.attachments[0]).toMatchObject({ name: "plan.pdf", sizeBytes: 1200 });
    expect(sent.uploads?.[0]?.fileId).toBe(fileId);
    expect((await call("GET", `/api/v1/files/${fileId}/url`, { as: "usr_farhan" })).status).toBe(200);
    expect((await call("GET", `/api/v1/files/${fileId}/url`, { as: "usr_nadia" })).status).toBe(404);
    expect(sent.attachments[0]).not.toHaveProperty("width");
  });

  it("stores image width and height, and validates them", async () => {
    const post = (a: Record<string, unknown>) =>
      call("POST", "/api/v1/conversations/ch_scriptor/messages", {
        as: "usr_misbah",
        body: { text: "", attachments: [{ name: "a.png", sizeBytes: 10, mimeType: "image/png", ...a }] },
      });
    const sent = await json<ChatMessageRecord>("POST", "/api/v1/conversations/ch_scriptor/messages", {
      as: "usr_misbah",
      body: { text: "", attachments: [{ name: "a.png", sizeBytes: 10, mimeType: "image/png", width: 640, height: 480 }] },
    });
    expect(sent.attachments[0]).toMatchObject({ width: 640, height: 480 });
    for (const bad of [{ width: 0 }, { height: -5 }, { width: 100000 }, { height: 12.5 }]) {
      expect((await post(bad)).status).toBe(400);
    }
  });
});

describe("editing, deleting and reacting", () => {
  it("edits your own message, refuses someone else, deletes and restores", async () => {
    const sent = await send("usr_misbah", "ch_scriptor", { text: "first draft" });
    const edited = await json<ChatMessageRecord>("PATCH", `/api/v1/messages/${sent.id}`, { as: "usr_misbah", body: { text: "second draft" } });
    expect(edited.text).toBe("second draft");
    expect(edited.editedAt).not.toBeNull();
    expect((await call("PATCH", `/api/v1/messages/${sent.id}`, { as: "usr_farhan", body: { text: "mine now" } })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/messages/${sent.id}`, { as: "usr_farhan" })).status).toBe(403);

    const gone = await json<ChatMessageRecord>("DELETE", `/api/v1/messages/${sent.id}`, { as: "usr_misbah" });
    expect(gone.deletedAt).not.toBeNull();
    expect(gone.text).toBe("");
    expect((await call("PATCH", `/api/v1/messages/${sent.id}`, { as: "usr_misbah", body: { text: "late" } })).status).toBe(400);
    const back = await json<ChatMessageRecord>("POST", `/api/v1/messages/${sent.id}/restore`, { as: "usr_misbah" });
    expect(back.deletedAt).toBeNull();
    expect(back.text).toBe("second draft");
  });

  it("moves other people's unread count when an unread message is deleted and restored", async () => {
    await json("POST", "/api/v1/conversations/ch_ledger/read", { as: "usr_rafi", status: 204 });
    const sent = await send("usr_misbah", "ch_ledger", { text: "unread then gone" });
    expect((await unreadOf("usr_rafi", "ch_ledger"))?.unreadCount).toBe(1);
    await json("DELETE", `/api/v1/messages/${sent.id}`, { as: "usr_misbah" });
    expect((await unreadOf("usr_rafi", "ch_ledger"))?.unreadCount).toBe(0);
    await json("POST", `/api/v1/messages/${sent.id}/restore`, { as: "usr_misbah" });
    expect((await unreadOf("usr_rafi", "ch_ledger"))?.unreadCount).toBe(1);
  });

  it("toggles a reaction on and off and shows it per viewer", async () => {
    const sent = await send("usr_misbah", "ch_scriptor", { text: "react to me" });
    const on = await json<ChatMessageRecord>("POST", `/api/v1/messages/${sent.id}/reactions`, { as: "usr_farhan", body: { emoji: "👍" } });
    expect(on.reactions).toEqual([{ emoji: "👍", count: 1, mine: true, names: [] }]);
    const second = await json<ChatMessageRecord>("POST", `/api/v1/messages/${sent.id}/reactions`, { as: "usr_rafi", body: { emoji: "👍" } });
    expect(second.reactions[0]).toMatchObject({ count: 2, mine: true, names: ["Farhan Mahmud"] });
    const off = await json<ChatMessageRecord>("POST", `/api/v1/messages/${sent.id}/reactions`, { as: "usr_farhan", body: { emoji: "👍" } });
    expect(off.reactions[0]).toMatchObject({ count: 1, mine: false });
    expect((await call("POST", `/api/v1/messages/${sent.id}/reactions`, { as: "usr_farhan", body: { emoji: "" } })).status).toBe(400);
  });

  it("runs a poll: counts votes per viewer, keeps one pick on a single poll, and lets only the author end it", async () => {
    const poll = { question: "Lunch today?", options: ["Biryani", "Khichuri", "Salad"], multiple: false, durationMinutes: null };
    const sent = await send("usr_misbah", "ch_scriptor", { text: "", poll });
    expect(sent.media?.poll).toMatchObject({ question: "Lunch today?", multiple: false, closed: false, totalVoters: 0, closesAt: null });
    const vote = (as: string, options: number[], status = 200) => json<ChatMessageRecord>("POST", `/api/v1/messages/${sent.id}/poll-votes`, { as, body: { options }, status });
    const first = await vote("usr_farhan", [1]);
    expect(first.media?.poll?.options.map((o) => [o.votes, o.mine])).toEqual([[0, false], [1, true], [0, false]]);
    const changed = await vote("usr_farhan", [2]);
    expect(changed.media?.poll?.options.map((o) => o.votes)).toEqual([0, 0, 1]);
    const other = await vote("usr_rafi", [2]);
    expect(other.media?.poll).toMatchObject({ totalVoters: 2, options: [{ votes: 0 }, { votes: 0 }, { votes: 2, mine: true }] });
    await vote("usr_rafi", [0, 1], 400);
    await vote("usr_rafi", [5], 400);
    const cleared = await vote("usr_rafi", []);
    expect(cleared.media?.poll?.totalVoters).toBe(1);
    expect((await call("POST", `/api/v1/messages/${sent.id}/poll/close`, { as: "usr_farhan" })).status).toBe(403);
    const closed = await json<ChatMessageRecord>("POST", `/api/v1/messages/${sent.id}/poll/close`, { as: "usr_misbah" });
    expect(closed.media?.poll).toMatchObject({ closed: true });
    await vote("usr_rafi", [0], 400);
  });

  it("closes a timed poll by its time and checks a poll's shape", async () => {
    await send("usr_misbah", "ch_scriptor", { text: "", poll: { question: "Too few", options: ["Only one"], multiple: false, durationMinutes: null } }, 400);
    await send("usr_misbah", "ch_scriptor", { text: "", poll: { question: "Too short", options: ["A", "B"], multiple: false, durationMinutes: 1 } }, 400);
    const timed = await send("usr_misbah", "ch_scriptor", { text: "", poll: { question: "Soon", options: ["A", "B"], multiple: true, durationMinutes: 30 } });
    expect(timed.media?.poll?.closesAt).not.toBeNull();
    const both = await json<ChatMessageRecord>("POST", `/api/v1/messages/${timed.id}/poll-votes`, { as: "usr_farhan", body: { options: [0, 1] } });
    expect(both.media?.poll?.options.map((o) => o.mine)).toEqual([true, true]);
    expect((await call("POST", `/api/v1/messages/${timed.id}/poll-votes`, { body: { options: [0] } })).status).toBe(401);
    expect((await call("POST", `/api/v1/messages/${timed.id}/poll-votes`, { as: "usr_misbah", body: { options: [] } })).status).toBe(200);
  });

  it("pins and unpins, and lists pins newest first", async () => {
    const a = await send("usr_misbah", "ch_scriptor", { text: "pin a" });
    const b = await send("usr_misbah", "ch_scriptor", { text: "pin b" });
    for (const m of [a, b]) expect((await json<ChatMessageRecord>("POST", `/api/v1/messages/${m.id}/pin`, { as: "usr_farhan" })).pinned).toBe(true);
    const pins = await json<ChatMessageRecord[]>("GET", "/api/v1/conversations/ch_scriptor/pins", { as: "usr_misbah" });
    expect(pins.map((p) => p.id).slice(0, 2)).toEqual([b.id, a.id]);
    expect((await json<ChatMessageRecord>("DELETE", `/api/v1/messages/${a.id}/pin`, { as: "usr_farhan" })).pinned).toBe(false);
    expect((await call("POST", `/api/v1/messages/${a.id}/pin`, { as: "usr_misbah" })).status).toBe(200);
    const detail = await json<ChannelDetail>("GET", "/api/v1/conversations/ch_scriptor", { as: "usr_misbah" });
    expect(detail.pinnedCount).toBeGreaterThanOrEqual(2);
  });
});

describe("secret messages", () => {
  const list = (as: string) => json<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", { as });

  it("shows a secret message only to the people chosen, in every way a message can be read", async () => {
    const sent = await send("usr_misbah", "ch_scriptor", { text: "secret plan alpha", secretTo: ["usr_farhan"] });
    expect(sent.secretTo?.sort()).toEqual(["usr_farhan", "usr_misbah"]);
    const seenBy = async (as: string) => (await list(as)).items.some((m) => m.id === sent.id);
    expect(await seenBy("usr_misbah")).toBe(true);
    expect(await seenBy("usr_farhan")).toBe(true);
    expect(await seenBy("usr_rafi")).toBe(false);

    // Search, reactions, thread and pins read as "not found" for someone outside.
    const hits = await json<ChatMessageRecord[]>("GET", "/api/v1/conversations/ch_scriptor/pins", { as: "usr_rafi" });
    expect(hits.some((m) => m.id === sent.id)).toBe(false);
    expect((await call("POST", `/api/v1/messages/${sent.id}/reactions`, { as: "usr_rafi", body: { emoji: "👍" } })).status).toBe(404);
    expect((await call("GET", `/api/v1/messages/${sent.id}/thread`, { as: "usr_rafi" })).status).toBe(404);
    expect((await call("POST", `/api/v1/messages/${sent.id}/pin`, { as: "usr_rafi" })).status).toBe(404);
    expect((await call("DELETE", `/api/v1/messages/${sent.id}`, { as: "usr_rafi" })).status).toBe(404);
  });

  it("keeps replies secret to the same people and refuses people outside the conversation", async () => {
    const root = await send("usr_misbah", "ch_scriptor", { text: "secret root beta", secretTo: ["usr_farhan"] });
    const reply = await send("usr_farhan", "ch_scriptor", { text: "secret reply beta", threadRootId: root.id, alsoInChannel: true });
    expect(reply.secretTo?.sort()).toEqual(["usr_farhan", "usr_misbah"]);
    expect((await list("usr_rafi")).items.some((m) => m.id === reply.id)).toBe(false);
    await send("usr_rafi", "ch_scriptor", { text: "sneaky", threadRootId: root.id }, 404);
    await send("usr_misbah", "ch_scriptor", { text: "nobody", secretTo: ["usr_does_not_exist"] }, 400);
  });

  it("does not add to anyone else's unread count", async () => {
    const before = (await unreadOf("usr_rafi", "ch_scriptor"))?.unreadCount ?? 0;
    await send("usr_misbah", "ch_scriptor", { text: "secret gamma", secretTo: ["usr_farhan"] });
    expect((await unreadOf("usr_rafi", "ch_scriptor"))?.unreadCount ?? 0).toBe(before);
  });
});

describe("replying to a message in the channel", () => {
  const list = (as: string) => json<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", { as });
  const find = async (as: string, id: string) => (await list(as)).items.find((m) => m.id === id);

  it("quotes the original, stays in the channel and starts no thread", async () => {
    const original = await send("usr_misbah", "ch_scriptor", { text: "**Reply** target one" });
    const reply = await send("usr_farhan", "ch_scriptor", { text: "answer one", replyToId: original.id });
    expect(reply.threadRootId).toBeNull();
    expect(reply.replyTo).toEqual({ id: original.id, authorId: "usr_misbah", authorName: "Misbah Khan", text: "Reply target one", deleted: false });
    expect((await find("usr_rafi", original.id))?.replyCount).toBe(0);

    await json("PATCH", `/api/v1/messages/${original.id}`, { as: "usr_misbah", body: { text: "Changed" } });
    expect((await find("usr_rafi", reply.id))?.replyTo?.text).toBe("Changed");
    await json("DELETE", `/api/v1/messages/${original.id}`, { as: "usr_misbah" });
    expect((await find("usr_rafi", reply.id))?.replyTo).toMatchObject({ text: "", deleted: true });
  });

  it("tells the person who was answered, once, unless they muted the channel", async () => {
    const original = await send("usr_misbah", "ch_scriptor", { text: "notify target" });
    const told = async () =>
      (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_misbah")).all()).filter((n) => n.payload.title === "Farhan Mahmud replied to you in #scriptor").length;
    const before = await told();
    await send("usr_farhan", "ch_scriptor", { text: "ping back", replyToId: original.id });
    expect(await told()).toBe(before + 1);
    await json("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_misbah", body: { muted: true } });
    await send("usr_farhan", "ch_scriptor", { text: "ping again", replyToId: original.id });
    await json("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_misbah", body: { muted: false } });
    expect(await told()).toBe(before + 1);
  });

  it("keeps a reply to a secret message secret", async () => {
    const secret = await send("usr_misbah", "ch_scriptor", { text: "secret quote delta", secretTo: ["usr_farhan"] });
    await send("usr_rafi", "ch_scriptor", { text: "peek", replyToId: secret.id }, 404);
    const reply = await send("usr_farhan", "ch_scriptor", { text: "secret answer delta", replyToId: secret.id });
    expect(reply.secretTo?.sort()).toEqual(["usr_farhan", "usr_misbah"]);
    expect(await find("usr_rafi", reply.id)).toBeUndefined();
  });

  it("refuses another conversation's message, a reply inside a thread, and a thread reply at the same time", async () => {
    const elsewhere = await send("usr_misbah", "ch_ledger", { text: "other channel" });
    await send("usr_misbah", "ch_scriptor", { text: "x", replyToId: elsewhere.id }, 404);
    const root = await send("usr_misbah", "ch_scriptor", { text: "root for refusal" });
    const inThread = await send("usr_farhan", "ch_scriptor", { text: "in thread", threadRootId: root.id });
    await send("usr_misbah", "ch_scriptor", { text: "x", replyToId: inThread.id }, 400);
    await send("usr_misbah", "ch_scriptor", { text: "x", replyToId: root.id, threadRootId: root.id }, 400);
  });
});

describe("threads", () => {
  it("keeps a reply out of the channel unless it is also sent there, and counts replies on the root", async () => {
    const root = await send("usr_misbah", "ch_ledger", { text: "thread root" });
    const reply = await send("usr_rafi", "ch_ledger", { text: "quiet reply", threadRootId: root.id });
    const both = await send("usr_karim", "ch_ledger", { text: "loud reply", threadRootId: root.id, alsoInChannel: true });
    expect(reply).toMatchObject({ threadRootId: root.id, alsoInChannel: false });
    expect(both.alsoInChannel).toBe(true);

    const list = await json<ChatMessagePage>("GET", "/api/v1/conversations/ch_ledger/messages", { as: "usr_misbah" });
    const texts = list.items.map((m) => m.text);
    expect(texts).toContain("thread root");
    expect(texts).toContain("loud reply");
    expect(texts).not.toContain("quiet reply");
    expect(list.items.find((m) => m.id === root.id)?.replyCount).toBe(2);

    const thread = await json<ChatThread>("GET", `/api/v1/messages/${root.id}/thread`, { as: "usr_misbah" });
    expect(thread.replies.map((r) => r.text)).toEqual(["quiet reply", "loud reply"]);
    expect(thread.channel).toMatchObject({ id: "ch_ledger", canPost: true, archived: false });
    const note = await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, "usr_misbah"), eq(schema.notifications.kind, "thread_reply"))).all();
    expect(note.length).toBeGreaterThan(0);
  });

  it("refuses a reply to a reply", async () => {
    const root = await send("usr_misbah", "ch_ledger", { text: "root two" });
    const reply = await send("usr_rafi", "ch_ledger", { text: "reply two", threadRootId: root.id });
    expect((await call("POST", "/api/v1/conversations/ch_ledger/messages", { as: "usr_misbah", body: { text: "deeper", threadRootId: reply.id } })).status).toBe(400);
  });
});

describe("unread", () => {
  it("counts for the nav badge, skips muted conversations, and clears on read", async () => {
    await json("POST", "/api/v1/conversations/ch_scriptor/read", { as: "usr_rafi", status: 204 });
    await json("POST", "/api/v1/conversations/ch_ledger/read", { as: "usr_rafi", status: 204 });
    const base = (await json<{ count: number }>("GET", "/api/v1/conversations/unread-count", { as: "usr_rafi" })).count;
    await send("usr_misbah", "ch_scriptor", { text: "badge one" });
    await send("usr_misbah", "ch_scriptor", { text: "badge two" });
    expect((await json<{ count: number }>("GET", "/api/v1/conversations/unread-count", { as: "usr_rafi" })).count).toBe(base + 2);
    expect((await unreadOf("usr_rafi", "ch_scriptor"))?.unreadCount).toBe(2);

    const muted = await json<ChannelSummary>("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_rafi", body: { muted: true } });
    expect(muted.muted).toBe(true);
    expect((await json<{ count: number }>("GET", "/api/v1/conversations/unread-count", { as: "usr_rafi" })).count).toBe(base);
    await json("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_rafi", body: { muted: false } });

    await json("POST", "/api/v1/conversations/ch_scriptor/read", { as: "usr_rafi", status: 204 });
    expect((await unreadOf("usr_rafi", "ch_scriptor"))).toMatchObject({ unreadCount: 0, mentioned: false });
    expect((await json<ChannelDetail>("GET", "/api/v1/conversations/ch_scriptor", { as: "usr_rafi" })).lastReadAt).not.toBeNull();
  });

  it("stores the Clear clutter toggle per person", async () => {
    expect(await json("PATCH", "/api/v1/conversations/ch_general/me", { as: "usr_misbah", body: { clearClutter: true } })).toEqual({ clearClutter: true });
    expect((await json<ChannelDetail>("GET", "/api/v1/conversations/ch_general", { as: "usr_misbah" })).clearClutter).toBe(true);
    expect((await json<ChannelDetail>("GET", "/api/v1/conversations/ch_general", { as: "usr_nadia" })).clearClutter).toBe(false);
    expect((await call("PATCH", "/api/v1/conversations/ch_general/me", { as: "usr_misbah", body: {} })).status).toBe(400);
  });
});

describe("channel files", () => {
  it("lists images, documents and links, hides them from non-members, and pages by date", async () => {
    await send("usr_misbah", "ch_scriptor", { text: "", attachments: [{ name: "pic.png", sizeBytes: 10, mimeType: "image/png", width: 4, height: 4 }] });
    await send("usr_misbah", "ch_scriptor", { text: "", attachments: [{ name: "spec.pdf", sizeBytes: 10, mimeType: "application/pdf" }] });
    await send("usr_misbah", "ch_scriptor", { text: "read https://example.com/files-gallery please" });
    const get = (type: string, as = "usr_farhan", extra = "") =>
      json<{ items: ChatMessageRecord[]; nextBefore: string | null }>("GET", `/api/v1/conversations/ch_scriptor/files?type=${type}${extra}`, { as });
    const images = await get("images");
    expect(images.items.map((m) => m.attachments[0]?.name)).toContain("pic.png");
    expect(images.items.every((m) => m.attachments.some((a) => a.mimeType.startsWith("image/")))).toBe(true);
    const docs = await get("documents");
    expect(docs.items.map((m) => m.attachments[0]?.name)).toContain("spec.pdf");
    expect(docs.items.some((m) => m.attachments.some((a) => a.name === "pic.png") && !m.attachments.some((a) => !a.mimeType.startsWith("image/")))).toBe(false);
    const links = await get("links");
    expect(links.items.map((m) => m.text)).toContain("read https://example.com/files-gallery please");
    expect(links.nextBefore).toBeNull();
    const old = await get("links", "usr_farhan", "&before=2000-01-01T00:00:00.000Z");
    expect(old.items).toEqual([]);
    expect((await call("GET", "/api/v1/conversations/ch_scriptor/files?type=nope", { as: "usr_farhan" })).status).toBe(400);
    expect((await call("GET", "/api/v1/conversations/ch_lab_hiring/files?type=images", { as: "usr_misbah" })).status).toBe(403);
  });
});

describe("export audit and secret reply counts", () => {
  it("records a member's browser export in the audit log, for members only", async () => {
    const ok = await call("POST", "/api/v1/conversations/ch_scriptor/export-audit", { as: "usr_misbah", body: { format: "csv", count: 12 } });
    expect(ok.status).toBe(204);
    const rows = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.targetId, "ch_scriptor"), eq(schema.auditLog.action, "chat.exported"))).all();
    expect(rows.some((r) => r.actorId === "usr_misbah" && r.details.includes("12 messages as csv"))).toBe(true);
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/export-audit", { as: "usr_misbah", body: { format: "xml", count: 1 } })).status).toBe(400);
    expect((await call("POST", "/api/v1/conversations/ch_lab_hiring/export-audit", { as: "usr_misbah", body: { format: "csv", count: 1 } })).status).toBe(403);
  });

  it("does not let a secret reply move a public thread's reply count", async () => {
    const root = await send("usr_misbah", "ch_scriptor", { text: "public root for counts" });
    await send("usr_misbah", "ch_scriptor", { text: "secret reply", threadRootId: root.id, secretTo: ["usr_farhan"] });
    const page = await json<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_rafi" });
    expect(page.items.find((m) => m.id === root.id)?.replyCount).toBe(0);
  });

  it("refuses a before value that is not a date on the files route", async () => {
    expect((await call("GET", "/api/v1/conversations/ch_scriptor/files?type=links&before=soon", { as: "usr_misbah" })).status).toBe(400);
  });
});

describe("link previews", () => {
  it("serves a cached preview, refuses unsafe or unknown links and needs sign-in", async () => {
    const now = Date.now();
    await db().insert(schema.linkPreviews).values({ url: "https://cached.example.com/post", title: "Cached title", description: "About it", siteName: "Cached", found: 1, fetchedAt: now, expiresAt: now + 60_000 });
    await db().insert(schema.linkPreviews).values({ url: "https://nothing.example.com/", title: null, description: null, siteName: null, found: 0, fetchedAt: now, expiresAt: now + 60_000 });
    const q = (u: string, as = "usr_misbah") => call("GET", `/api/v1/chat/link-preview?url=${encodeURIComponent(u)}`, { as });
    const hit = await q("https://cached.example.com/post");
    expect(hit.status).toBe(200);
    expect(await hit.json()).toEqual({ url: "https://cached.example.com/post", title: "Cached title", description: "About it", siteName: "Cached" });
    expect((await q("https://nothing.example.com/")).status).toBe(404);
    expect((await q("http://cached.example.com/post")).status).toBe(404);
    expect((await q("https://127.0.0.1/")).status).toBe(404);
    expect((await call("GET", "/api/v1/chat/link-preview?url=nope", { as: "usr_misbah" })).status).toBe(400);
    expect((await call("GET", "/api/v1/chat/link-preview?url=https%3A%2F%2Fcached.example.com%2Fpost")).status).toBe(401);
  });
});

describe("search", () => {
  it("finds messages across the conversations the viewer can read, never others'", async () => {
    await send("usr_misbah", "ch_scriptor", { text: "zebrafish deployment" });
    await send("usr_ayesha", "dm_ayesha_nadia", { text: "zebrafish secret" });
    const hits = await json<ChatSearchHit[]>("GET", "/api/v1/conversations/search?q=ZEBRAfish", { as: "usr_farhan" });
    expect(hits.map((h) => h.message.text)).toEqual(["zebrafish deployment"]);
    expect(hits[0]?.channel).toMatchObject({ id: "ch_scriptor", kind: "project", name: "scriptor" });
    const own = await json<ChatSearchHit[]>("GET", "/api/v1/conversations/search?q=zebrafish", { as: "usr_nadia" });
    expect(own.map((h) => h.channel.id)).toEqual(["dm_ayesha_nadia"]);
    const inChannel = await json<ChatSearchHit[]>("GET", "/api/v1/conversations/ch_scriptor/search?q=zebrafish", { as: "usr_misbah" });
    expect(inChannel).toHaveLength(1);
  });

  it("needs two characters and the right to read the conversation", async () => {
    expect((await call("GET", "/api/v1/conversations/search?q=a", { as: "usr_misbah" })).status).toBe(400);
    expect((await call("GET", "/api/v1/conversations/ch_lab_hiring/search?q=ab", { as: "usr_misbah" })).status).toBe(403);
  });
});

describe("starting conversations", () => {
  it("opens the existing DM, creates a new one once, and refuses bad picks", async () => {
    const existing = await json<ChannelSummary>("POST", "/api/v1/conversations", { as: "usr_misbah", body: { kind: "dm", personIds: ["usr_nadia"] } });
    expect(existing.id).toBe("dm_misbah_nadia");
    const fresh = await json<ChannelSummary>("POST", "/api/v1/conversations", { as: "usr_ayesha", body: { kind: "dm", personIds: ["usr_misbah"] } });
    expect(fresh).toMatchObject({ kind: "dm", name: "Misbah Khan" });
    const again = await json<ChannelSummary>("POST", "/api/v1/conversations", { as: "usr_misbah", body: { kind: "dm", personIds: ["usr_ayesha"] } });
    expect(again.id).toBe(fresh.id);
    expect((await call("POST", "/api/v1/conversations", { as: "usr_misbah", body: { kind: "dm", personIds: ["usr_misbah"] } })).status).toBe(400);
    expect((await call("POST", "/api/v1/conversations", { as: "usr_misbah", body: { kind: "dm", personIds: ["usr_jamal"] } })).status).toBe(400);
  });

  it("lets only Admins create channels, with a valid unique name", async () => {
    const body = { kind: "channel", name: "lab-reading", topic: "Papers", private: true, memberIds: ["usr_nadia"] };
    expect((await call("POST", "/api/v1/conversations", { as: "usr_misbah", body })).status).toBe(403);
    const made = await json<ChannelSummary>("POST", "/api/v1/conversations", { as: "usr_farhan", body });
    expect(made).toMatchObject({ kind: "private", name: "lab-reading", topic: "Papers", memberCount: 2 });
    expect((await groups("usr_nadia")).private.map((c) => c.id)).toContain(made.id);
    expect((await call("GET", `/api/v1/conversations/${made.id}`, { as: "usr_misbah" })).status).toBe(403);
    const page = await json<ChatMessagePage>("GET", `/api/v1/conversations/${made.id}/messages`, { as: "usr_nadia" });
    expect(page.items[0]).toMatchObject({ kind: "system", systemEvent: "created", text: "Farhan Mahmud created #lab-reading" });
    expect((await call("POST", "/api/v1/conversations", { as: "usr_farhan", body })).status).toBe(409);
    expect((await call("POST", "/api/v1/conversations", { as: "usr_farhan", body: { ...body, name: "Bad Name" } })).status).toBe(400);
  });

  it("lets only Superadmins archive and restore company and private channels, audited and read-only", async () => {
    const made = await json<ChannelSummary>("POST", "/api/v1/conversations", {
      as: "usr_tanvir",
      body: { kind: "channel", name: "old-notices", topic: "Retired", private: false, memberIds: [] },
    });
    expect(made).toMatchObject({ kind: "company", archived: false, canArchive: true });
    expect((await unreadOf("usr_farhan", made.id))?.canArchive).toBe(false);

    expect((await call("POST", `/api/v1/conversations/${made.id}/archive`, { as: "usr_misbah" })).status).toBe(403);
    expect((await call("POST", `/api/v1/conversations/${made.id}/archive`, { as: "usr_farhan" })).status).toBe(403);

    const archived = await json<ChannelSummary>("POST", `/api/v1/conversations/${made.id}/archive`, { as: "usr_tanvir" });
    expect(archived).toMatchObject({ archived: true, canPost: false, canArchive: true });
    // A second archive is harmless.
    expect((await json<ChannelSummary>("POST", `/api/v1/conversations/${made.id}/archive`, { as: "usr_tanvir" })).archived).toBe(true);
    expect((await call("POST", `/api/v1/conversations/${made.id}/messages`, { as: "usr_misbah", body: { text: "too late" } })).status).toBe(403);
    const page = await json<ChatMessagePage>("GET", `/api/v1/conversations/${made.id}/messages`, { as: "usr_misbah" });
    expect(page.items.at(-1)).toMatchObject({ kind: "system", systemEvent: "archived" });
    const company = (await groups("usr_misbah")).company;
    expect(company.at(-1)?.id).toBe(made.id);

    const audits = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, made.id)).all();
    expect(audits.map((a) => a.action)).toEqual(["chat.channel_archived"]);

    const restored = await json<ChannelSummary>("POST", `/api/v1/conversations/${made.id}/restore`, { as: "usr_tanvir" });
    expect(restored).toMatchObject({ archived: false, canPost: true });
    await send("usr_misbah", made.id, { text: "back again" });
    expect((await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, made.id)).all()).map((a) => a.action).sort()).toEqual([
      "chat.channel_archived",
      "chat.channel_restored",
    ]);
  });

  it("lets a Superadmin archive and restore a project channel too, but not an Admin", async () => {
    expect((await unreadOf("usr_tanvir", "ch_scriptor"))?.canArchive).toBe(true);
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/archive", { as: "usr_farhan" })).status).toBe(403);
    const archived = await json<ChannelSummary>("POST", "/api/v1/conversations/ch_scriptor/archive", { as: "usr_tanvir" });
    expect(archived).toMatchObject({ archived: true, canPost: false });
    expect((await json<ChannelSummary>("POST", "/api/v1/conversations/ch_scriptor/restore", { as: "usr_tanvir" })).archived).toBe(false);
  });

  it("lets only Superadmins delete company and private channels: gone for everyone, name free again, audited", async () => {
    const made = await json<ChannelSummary>("POST", "/api/v1/conversations", {
      as: "usr_tanvir",
      body: { kind: "channel", name: "to-delete", topic: "", private: false, memberIds: [] },
    });
    expect(made).toMatchObject({ kind: "company", canDelete: true });
    expect((await unreadOf("usr_farhan", made.id))?.canDelete).toBe(false);
    expect((await unreadOf("usr_tanvir", "ch_scriptor"))?.canDelete).toBe(false);

    expect((await call("DELETE", `/api/v1/conversations/${made.id}`, { as: "usr_misbah" })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/conversations/${made.id}`, { as: "usr_farhan" })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/conversations/${made.id}`, { as: "usr_tanvir" })).status).toBe(204);

    expect(await unreadOf("usr_misbah", made.id)).toBeUndefined();
    expect(await unreadOf("usr_tanvir", made.id)).toBeUndefined();
    expect((await call("GET", `/api/v1/conversations/${made.id}`, { as: "usr_tanvir" })).status).toBe(404);
    expect((await call("POST", `/api/v1/conversations/${made.id}/messages`, { as: "usr_misbah", body: { text: "hello?" } })).status).toBe(404);
    expect((await call("DELETE", `/api/v1/conversations/${made.id}`, { as: "usr_tanvir" })).status).toBe(404);
    const audits = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, made.id)).all();
    expect(audits.map((a) => a.action)).toEqual(["chat.channel_deleted"]);

    const again = await json<ChannelSummary>("POST", "/api/v1/conversations", {
      as: "usr_tanvir",
      body: { kind: "channel", name: "to-delete", topic: "", private: false, memberIds: [] },
    });
    expect(again.id).not.toBe(made.id);
    expect(again.name).toBe("to-delete");
  });

  it("refuses to delete project channels and DMs", async () => {
    expect((await call("DELETE", "/api/v1/conversations/ch_scriptor", { as: "usr_tanvir" })).status).toBe(400);
    expect((await call("DELETE", "/api/v1/conversations/dm_farhan_tanvir", { as: "usr_tanvir" })).status).toBe(400);
  });

  it("refuses to archive DMs and private channels the Superadmin is not in", async () => {
    expect((await call("POST", "/api/v1/conversations/dm_farhan_tanvir/archive", { as: "usr_tanvir" })).status).toBe(400);
    expect((await call("POST", "/api/v1/conversations/ch_devops/archive", { as: "usr_tanvir" })).status).toBe(403);
    expect((await call("POST", "/api/v1/conversations/ch_nope/archive", { as: "usr_tanvir" })).status).toBe(404);
  });

  it("lists the people a DM can start with, without the viewer", async () => {
    const people = await json<{ id: string }[]>("GET", "/api/v1/conversations/people", { as: "usr_misbah" });
    expect(people.some((p) => p.id === "usr_misbah")).toBe(false);
    expect(people.some((p) => p.id === "usr_nadia")).toBe(true);
    expect(people.some((p) => p.id === "usr_jamal")).toBe(false);
  });
});

describe("services for other modules", () => {
  it("creates a project channel, syncs its members, archives it and sends direct messages", async () => {
    expect(projectConversationId("prj_testproj")).toBe("ch_testproj");
    const d = db();
    const now = Date.now();
    await d.batch([
      ...(projectConversationItems(d, { projectId: "prj_testproj", name: "Test Proj", entityId: "solutions", memberIds: ["usr_misbah", "usr_farhan"], createdBy: "usr_farhan", now }) as [never]),
    ]);
    expect((await json<ChannelDetail>("GET", "/api/v1/conversations/ch_testproj", { as: "usr_misbah" })).name).toBe("test-proj");
    expect((await call("GET", "/api/v1/conversations/ch_testproj", { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", "/api/v1/conversations/ch_testproj", { as: "usr_rafi" })).status).toBe(200);

    const sync = await projectConversationMemberItems(d, { projectId: "prj_testproj", memberIds: ["usr_farhan", "usr_nadia"], now });
    await d.batch(sync as [never]);
    expect((await call("GET", "/api/v1/conversations/ch_testproj", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/conversations/ch_testproj", { as: "usr_nadia" })).status).toBe(200);

    await d.batch([projectConversationArchiveItem(d, { projectId: "prj_testproj", archived: true, by: "usr_farhan", now })]);
    const archived = await json<ChannelDetail>("GET", "/api/v1/conversations/ch_testproj", { as: "usr_nadia" });
    expect(archived).toMatchObject({ archived: true, canPost: false });
    expect((await call("POST", "/api/v1/conversations/ch_testproj/messages", { as: "usr_nadia", body: { text: "hi" } })).status).toBe(403);
    expect((await call("POST", `/api/v1/messages/${projectConversationId("x")}.y/reactions`, { as: "usr_nadia", body: { emoji: "x" } })).status).toBe(404);
    await d.batch([projectConversationArchiveItem(d, { projectId: "prj_testproj", archived: false, by: "usr_farhan", now })]);
    expect((await json<ChannelDetail>("GET", "/api/v1/conversations/ch_testproj", { as: "usr_nadia" })).archived).toBe(false);
  });

  it("sends a DM from one person to others, creating the DM and notifying them", async () => {
    const cookie = await sessionFor("usr_farhan");
    // sendDirectMessages needs a request context; the people route is not involved, so drive it through a tiny harness.
    const { Hono } = await import("hono");
    const { createDb } = await import("@big-brain/db");
    const app = new Hono<{ Bindings: typeof env; Variables: { db: ReturnType<typeof createDb> } }>();
    app.post("/send", async (c) => {
      c.set("db", createDb(c.env.DB));
      await sendDirectMessages(c as never, { fromId: "usr_farhan", toIds: ["usr_nadia", "usr_nadia", "usr_farhan"], text: "Meeting invite: Sprint review" });
      return c.json({ ok: true });
    });
    const res = await app.fetch(new Request("https://brain.test/send", { method: "POST", headers: { cookie } }), env, { waitUntil() {}, passThroughOnException() {} } as never);
    expect(res.status).toBe(200);
    const page = await json<ChatMessagePage>("GET", `/api/v1/conversations/${(await groups("usr_nadia")).direct.find((c) => c.name === "Farhan Mahmud")?.id}/messages`, { as: "usr_nadia" });
    expect(page.items.map((m) => m.text)).toContain("Meeting invite: Sprint review");
    const dms = await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, "usr_nadia"), eq(schema.notifications.kind, "direct_message"))).all();
    expect(dms.length).toBeGreaterThan(0);
  });
});

describe("live events", () => {
  it("pushes a new message to an open WebSocket, rendered for that viewer", async () => {
    const cookie = await sessionFor("usr_farhan");
    const res = await SELF.fetch("https://brain.test/ws/conversations/ch_ledger", { headers: { upgrade: "websocket", cookie } });
    expect(res.status).toBe(101);
    const ws = res.webSocket as WebSocket;
    ws.accept();
    const events: ChatEvent[] = [];
    ws.addEventListener("message", (e) => events.push(JSON.parse(String(e.data)) as ChatEvent));
    const sent = await send("usr_misbah", "ch_ledger", { text: "live hello" });
    await json("POST", `/api/v1/messages/${sent.id}/reactions`, { as: "usr_farhan", body: { emoji: "🔥" } });
    for (let i = 0; i < 50 && events.length < 2; i++) await new Promise((r) => setTimeout(r, 20));
    expect(events[0]).toMatchObject({ type: "message", message: { id: sent.id, text: "live hello" } });
    expect(events[1]).toMatchObject({ type: "message_updated", message: { id: sent.id, reactions: [{ emoji: "🔥", mine: true }] } });
    ws.close();
  });

  it("refuses a socket without a session, outside the conversation, or from another origin", async () => {
    const plain = await SELF.fetch("https://brain.test/ws/conversations/ch_ledger", { headers: { upgrade: "websocket" } });
    expect(plain.status).toBe(401);
    const stranger = await SELF.fetch("https://brain.test/ws/conversations/dm_ayesha_nadia", { headers: { upgrade: "websocket", cookie: await sessionFor("usr_tanvir") } });
    expect(stranger.status).toBe(403);
    const foreign = await SELF.fetch("https://brain.test/ws/conversations/ch_ledger", { headers: { upgrade: "websocket", origin: "https://evil.example", cookie: await sessionFor("usr_misbah") } });
    expect(foreign.status).toBe(403);
    const notSocket = await SELF.fetch("https://brain.test/ws/conversations/ch_ledger", { headers: { cookie: `${SESSION_COOKIE}=x` } });
    expect(notSocket.status).toBe(426);
  });
});

describe("clip messages", () => {
  const makeClip = async (as: string, title: string) => {
    const fileId = newId("fil");
    await env.FILES.put(`clip/${fileId}`, "x");
    await db().insert(schema.files).values({ id: fileId, r2Key: `clip/${fileId}`, filename: "clip", contentType: "video/mp4", sizeBytes: 1000, ownerModule: "clip", uploadedBy: as, createdAt: Date.now(), confirmedAt: Date.now() });
    return json<{ id: string }>("POST", "/api/v1/clips", { as, status: 201, body: { title, videoFileId: fileId, durationMs: 4200 } });
  };

  it("sends a clip with no text, storing title and length from the clips row", async () => {
    const clip = await makeClip("usr_misbah", "Chat clip title");
    const sent = await send("usr_misbah", "ch_scriptor", { text: "", clipId: clip.id, clientId: "clip-1" });
    expect(sent.text).toBe("");
    expect(sent.media).toEqual({ kind: "clip", title: "Chat clip title", clipId: clip.id, durationMs: 4200 });
    const page = await json<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_farhan" });
    expect(page.items.find((m) => m.id === sent.id)?.media).toMatchObject({ kind: "clip", clipId: clip.id });
  });

  it("refuses a removed or unknown clip with 400 and a plain message", async () => {
    const clip = await makeClip("usr_misbah", "Chat clip gone");
    await call("DELETE", `/api/v1/clips/${clip.id}`, { as: "usr_misbah" });
    for (const clipId of [clip.id, "clp_unknown"]) {
      const res = await call("POST", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_misbah", body: { text: "", clipId } });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { message: string } }).error.message).toBe("That clip was removed.");
    }
  });

  it("flags an old clip message as removed once the clip is deleted", async () => {
    const clip = await makeClip("usr_misbah", "Chat clip later removed");
    const sent = await send("usr_misbah", "ch_scriptor", { text: "", clipId: clip.id });
    await call("DELETE", `/api/v1/clips/${clip.id}`, { as: "usr_misbah" });
    const page = await json<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_misbah" });
    expect(page.items.find((m) => m.id === sent.id)?.media).toMatchObject({ kind: "clip", removed: true });
  });

  it("still needs some content: no text, files or clip is refused", async () => {
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_misbah", body: { text: "" } })).status).toBe(400);
  });
});

describe("mark as unread", () => {
  it("puts the read position before a message and counts the messages from others after it", async () => {
    const a = await send("usr_misbah", "ch_scriptor", { text: "unread test one" });
    await send("usr_rafi", "ch_scriptor", { text: "unread test two" });
    const c3 = await send("usr_misbah", "ch_scriptor", { text: "unread test three" });
    await call("POST", "/api/v1/conversations/ch_scriptor/read", { as: "usr_farhan" });
    expect((await unreadOf("usr_farhan", "ch_scriptor"))?.unreadCount).toBe(0);

    const res = await json<{ unreadCount: number }>("POST", `/api/v1/messages/${a.id}/unread`, { as: "usr_farhan" });
    expect(res.unreadCount).toBeGreaterThanOrEqual(3);
    expect((await unreadOf("usr_farhan", "ch_scriptor"))?.unreadCount).toBe(res.unreadCount);
    const last = await json<{ unreadCount: number }>("POST", `/api/v1/messages/${c3.id}/unread`, { as: "usr_farhan" });
    expect(last.unreadCount).toBe(1);

    // Own messages are not counted against you; reading clears it again.
    const own = await send("usr_farhan", "ch_scriptor", { text: "my own words" });
    expect((await json<{ unreadCount: number }>("POST", `/api/v1/messages/${own.id}/unread`, { as: "usr_farhan" })).unreadCount).toBe(0);
    await call("POST", "/api/v1/conversations/ch_scriptor/read", { as: "usr_farhan" });
    expect((await unreadOf("usr_farhan", "ch_scriptor"))?.unreadCount).toBe(0);
  });

  it("refuses thread replies, hidden secret messages and people outside the project", async () => {
    const root = await send("usr_misbah", "ch_scriptor", { text: "thread root for unread" });
    const reply = await send("usr_rafi", "ch_scriptor", { text: "just a reply", threadRootId: root.id });
    expect((await call("POST", `/api/v1/messages/${reply.id}/unread`, { as: "usr_farhan" })).status).toBe(400);
    const secret = await send("usr_misbah", "ch_scriptor", { text: "secret for unread", secretTo: ["usr_farhan"] });
    expect((await call("POST", `/api/v1/messages/${secret.id}/unread`, { as: "usr_rafi" })).status).toBe(404);
    expect((await call("POST", `/api/v1/messages/${root.id}/unread`, { as: "usr_nadia" })).status).toBe(403);
  });
});

describe("saved messages", () => {
  const saved = (as: string) => json<{ items: { messageId: string; excerpt: string; channelName: string; authorName: string }[]; nextCursor: string | null }>("GET", "/api/v1/chat/saved", { as });

  it("keeps a private list with an excerpt, and removes the text when the message is deleted", async () => {
    const m = await send("usr_misbah", "ch_scriptor", { text: "  Remember   the   invoice  numbers  " });
    expect((await call("PUT", `/api/v1/messages/${m.id}/saved`, { as: "usr_farhan" })).status).toBe(204);
    const mine = await saved("usr_farhan");
    expect(mine.items[0]).toMatchObject({ messageId: m.id, excerpt: "Remember the invoice numbers", authorName: expect.any(String) });
    expect(await json<string[]>("GET", "/api/v1/chat/saved/ids", { as: "usr_farhan" })).toContain(m.id);
    // Nobody else sees it, and saving twice keeps one row.
    expect((await saved("usr_misbah")).items.some((i) => i.messageId === m.id)).toBe(false);
    await call("PUT", `/api/v1/messages/${m.id}/saved`, { as: "usr_farhan" });
    expect((await saved("usr_farhan")).items.filter((i) => i.messageId === m.id)).toHaveLength(1);

    await call("DELETE", `/api/v1/messages/${m.id}`, { as: "usr_misbah" });
    expect((await saved("usr_farhan")).items.find((i) => i.messageId === m.id)?.excerpt).toBe("");

    expect((await call("DELETE", `/api/v1/messages/${m.id}/saved`, { as: "usr_farhan" })).status).toBe(204);
    expect((await saved("usr_farhan")).items.some((i) => i.messageId === m.id)).toBe(false);
  });

  it("will not save a message you cannot see, or one in a conversation you are not in", async () => {
    const secret = await send("usr_misbah", "ch_scriptor", { text: "secret to save", secretTo: ["usr_farhan"] });
    expect((await call("PUT", `/api/v1/messages/${secret.id}/saved`, { as: "usr_rafi" })).status).toBe(404);
    expect((await call("PUT", `/api/v1/messages/${secret.id}/saved`, { as: "usr_nadia" })).status).toBe(403);
    expect((await call("PUT", `/api/v1/messages/${secret.id}/saved`, { as: "usr_farhan" })).status).toBe(204);
  });
});

describe("notification level", () => {
  const kindsFor = async (userId: string, marker: string) =>
    (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, userId)).all()).filter((n) => JSON.stringify(n.payload).includes(marker)).map((n) => n.kind);
  const setLevel = (as: string, level: string) => json<{ notifyLevel: string; muted: boolean }>("PATCH", "/api/v1/conversations/ch_scriptor/me", { as, body: { notifyLevel: level } });

  it("keeps muted and the level as one setting", async () => {
    expect(await setLevel("usr_farhan", "nothing")).toMatchObject({ notifyLevel: "nothing", muted: true });
    expect(await setLevel("usr_farhan", "all")).toMatchObject({ notifyLevel: "all", muted: false });
    const unmuted = await json<{ notifyLevel: string; muted: boolean }>("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_farhan", body: { muted: true } });
    expect(unmuted).toMatchObject({ notifyLevel: "nothing", muted: true });
    expect(await json<{ notifyLevel: string }>("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_farhan", body: { muted: false } })).toMatchObject({ notifyLevel: "all" });
    expect((await call("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_farhan", body: { notifyLevel: "loud" } })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_nadia", body: { notifyLevel: "all" } })).status).toBe(403);
  });

  it("tells people about every message only when they chose all, and nobody who chose nothing", async () => {
    await setLevel("usr_farhan", "all");
    await setLevel("usr_rafi", "nothing");
    await send("usr_misbah", "ch_scriptor", { text: "levelmarker plain message" });
    await send("usr_misbah", "ch_scriptor", { text: "levelmarker2 hello @Farhan @Rafi" });
    expect(await kindsFor("usr_farhan", "levelmarker plain")).toEqual(["channel_message"]);
    expect(await kindsFor("usr_rafi", "levelmarker plain")).toEqual([]);
    // A mention beats "all messages", so Farhan gets one notification, and Rafi's nothing still holds.
    expect(await kindsFor("usr_farhan", "levelmarker2")).toEqual(["mention"]);
    expect(await kindsFor("usr_rafi", "levelmarker2")).toEqual([]);
    // Nobody has to choose: a member who never touched the setting is told about every message.
    expect(await kindsFor("usr_imran", "levelmarker plain")).toEqual(["channel_message"]);
    await setLevel("usr_imran", "mentions");
    await send("usr_misbah", "ch_scriptor", { text: "levelmarker3 quiet one" });
    expect(await kindsFor("usr_imran", "levelmarker3")).toEqual([]);
    await setLevel("usr_imran", "all");
    await setLevel("usr_farhan", "all");
    await setLevel("usr_rafi", "all");
  });
});

describe("urgent messages", () => {
  const kindsFor = async (userId: string, marker: string) =>
    (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, userId)).all()).filter((n) => JSON.stringify(n.payload).includes(marker)).map((n) => n.kind);

  it("reaches everyone who can see it, even people who muted the channel, with one notification each", async () => {
    await json("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_rafi", body: { notifyLevel: "nothing" } });
    const sent = await send("usr_misbah", "ch_scriptor", { text: "urgentmarker server is down @Farhan", urgent: true });
    expect(sent.urgent).toBe(true);
    expect(await kindsFor("usr_rafi", "urgentmarker")).toEqual(["urgent_message"]);
    expect(await kindsFor("usr_farhan", "urgentmarker")).toEqual(["urgent_message"]);
    expect(await kindsFor("usr_misbah", "urgentmarker")).toEqual([]);
    expect(await kindsFor("usr_nadia", "urgentmarker")).toEqual([]); // not in the project
    await json("PATCH", "/api/v1/conversations/ch_scriptor/me", { as: "usr_rafi", body: { notifyLevel: "all" } });
  });

  it("stays inside the audience of a secret message", async () => {
    await send("usr_misbah", "ch_scriptor", { text: "urgentsecret now", urgent: true, secretTo: ["usr_farhan"] });
    expect(await kindsFor("usr_farhan", "urgentsecret")).toEqual(["urgent_message"]);
    expect(await kindsFor("usr_rafi", "urgentsecret")).toEqual([]);
  });

  it("allows five a day and then asks to send a normal message", async () => {
    for (let i = 0; i < 5; i += 1) await send("usr_imran", "ch_scriptor", { text: `urgent limit ${i}`, urgent: true });
    const res = await call("POST", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_imran", body: { text: "one too many", urgent: true } });
    expect(res.status).toBe(429);
    expect((await send("usr_imran", "ch_scriptor", { text: "a normal message still works" })).urgent).toBe(false);
  });
});

describe("reminders", () => {
  type Reminder = { id: string; messageId: string | null; note: string; excerpt: string; remindAt: string };
  const create = (as: string, body: Record<string, unknown>, status?: number) => json<Reminder>("POST", "/api/v1/chat/reminders", { as, body, ...(status ? { status } : {}) });
  const soon = () => new Date(Date.now() + 10 * 60_000).toISOString();

  it("keeps a private list, refuses past times and messages you cannot see", async () => {
    const m = await send("usr_misbah", "ch_scriptor", { text: "remindmarker send the invoice" });
    const rem = await create("usr_farhan", { messageId: m.id, remindAt: soon() }, 201);
    expect(rem).toMatchObject({ messageId: m.id, excerpt: "remindmarker send the invoice", note: "" });
    expect((await json<Reminder[]>("GET", "/api/v1/chat/reminders", { as: "usr_farhan" })).some((x) => x.id === rem.id)).toBe(true);
    expect((await json<Reminder[]>("GET", "/api/v1/chat/reminders", { as: "usr_misbah" })).some((x) => x.id === rem.id)).toBe(false);
    expect((await call("POST", "/api/v1/chat/reminders", { as: "usr_farhan", body: { messageId: m.id, remindAt: new Date(Date.now() - 1000).toISOString() } })).status).toBe(400);
    expect((await call("POST", "/api/v1/chat/reminders", { as: "usr_farhan", body: { remindAt: soon() } })).status).toBe(400);
    const secret = await send("usr_misbah", "ch_scriptor", { text: "secret to remind", secretTo: ["usr_farhan"] });
    expect((await call("POST", "/api/v1/chat/reminders", { as: "usr_rafi", body: { messageId: secret.id, remindAt: soon() } })).status).toBe(404);
    expect((await call("POST", "/api/v1/chat/reminders", { as: "usr_nadia", body: { messageId: m.id, remindAt: soon() } })).status).toBe(403);
    // Only the owner can cancel.
    expect((await call("DELETE", `/api/v1/chat/reminders/${rem.id}`, { as: "usr_rafi" })).status).toBe(404);
    expect((await call("DELETE", `/api/v1/chat/reminders/${rem.id}`, { as: "usr_farhan" })).status).toBe(204);
  });

  it("sends a due reminder once, as a notification that opens the message, and not a cancelled one", async () => {
    const m = await send("usr_misbah", "ch_scriptor", { text: "remindjob check the export" });
    const due = await create("usr_farhan", { messageId: m.id, remindAt: soon() }, 201);
    const note = await create("usr_farhan", { note: "remindjob call the vendor", remindAt: soon() }, 201);
    const cancelled = await create("usr_farhan", { note: "remindjob cancelled one", remindAt: soon() }, 201);
    await call("DELETE", `/api/v1/chat/reminders/${cancelled.id}`, { as: "usr_farhan" });
    await db().update(schema.chatReminders).set({ remindAt: Date.now() - 1000 }).where(eq(schema.chatReminders.userId, "usr_farhan"));

    (env as { CRON_SECRET?: string }).CRON_SECRET = "test-cron-secret";
    const run = () => call("POST", "/api/internal/jobs/chat-reminders", { headers: { "x-cron-secret": "test-cron-secret" } });
    expect((await run()).status).toBe(200);
    const mine = (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_farhan")).all()).filter((n) => n.kind === "chat_reminder");
    expect(mine.map((n) => n.payload.title).sort()).toEqual(["Reminder: remindjob call the vendor", "Reminder: remindjob check the export"]);
    expect(mine.find((n) => n.payload.title.includes("export"))?.payload.link).toBe(`/chat/?c=ch_scriptor&m=${encodeURIComponent(m.id)}`);
    await run();
    expect((await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_farhan")).all()).filter((n) => n.kind === "chat_reminder")).toHaveLength(2);
    expect((await json<Reminder[]>("GET", "/api/v1/chat/reminders", { as: "usr_farhan" })).some((x) => x.id === due.id || x.id === note.id)).toBe(false);
    expect((await call("POST", "/api/internal/jobs/chat-reminders", {})).status).toBe(404);
  });
});

describe("scheduled send", () => {
  type Scheduled = { id: string; channelId: string; channelName: string; text: string; sendAt: string };
  const schedule = (as: string, channel: string, body: Record<string, unknown>, status?: number) => json<Scheduled>("POST", `/api/v1/conversations/${channel}/scheduled`, { as, body, ...(status ? { status } : {}) });
  const soon = () => new Date(Date.now() + 10 * 60_000).toISOString();
  const run = () => {
    (env as { CRON_SECRET?: string }).CRON_SECRET = "test-cron-secret";
    return call("POST", "/api/internal/jobs/scheduled-messages", { headers: { "x-cron-secret": "test-cron-secret" } });
  };
  const texts = async () => (await json<{ items: { text: string; author: { id: string } | null }[] }>("GET", "/api/v1/conversations/ch_scriptor/messages", { as: "usr_misbah" })).items.map((m) => m.text);
  const makeDue = (id: string) => db().update(schema.scheduledMessages).set({ sendAt: Date.now() - 1000 }).where(eq(schema.scheduledMessages.id, id));

  it("keeps a private list, refuses bad times and channels you cannot read", async () => {
    const row = await schedule("usr_farhan", "ch_scriptor", { text: "schedmarker later", sendAt: soon() }, 201);
    expect(row).toMatchObject({ channelId: "ch_scriptor", text: "schedmarker later" });
    expect((await json<Scheduled[]>("GET", "/api/v1/chat/scheduled", { as: "usr_farhan" })).some((x) => x.id === row.id)).toBe(true);
    expect((await json<Scheduled[]>("GET", "/api/v1/chat/scheduled", { as: "usr_misbah" })).some((x) => x.id === row.id)).toBe(false);
    expect(await texts()).not.toContain("schedmarker later");
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/scheduled", { as: "usr_farhan", body: { text: "x", sendAt: new Date(Date.now() - 1000).toISOString() } })).status).toBe(400);
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/scheduled", { as: "usr_farhan", body: { text: "  ", sendAt: soon() } })).status).toBe(400);
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/scheduled", { as: "usr_nadia", body: { text: "x", sendAt: soon() } })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/chat/scheduled/${row.id}`, { as: "usr_rafi" })).status).toBe(404);
    expect((await call("DELETE", `/api/v1/chat/scheduled/${row.id}`, { as: "usr_farhan" })).status).toBe(204);
  });

  it("posts a due message once as its author, and not a cancelled one", async () => {
    const due = await schedule("usr_farhan", "ch_scriptor", { text: "schedjob post me", sendAt: soon() }, 201);
    const gone = await schedule("usr_farhan", "ch_scriptor", { text: "schedjob cancelled", sendAt: soon() }, 201);
    await call("DELETE", `/api/v1/chat/scheduled/${gone.id}`, { as: "usr_farhan" });
    await makeDue(due.id);
    await makeDue(gone.id);
    expect((await run()).status).toBe(200);
    await run();
    const all = await texts();
    expect(all.filter((t) => t === "schedjob post me")).toHaveLength(1);
    expect(all).not.toContain("schedjob cancelled");
    expect((await json<Scheduled[]>("GET", "/api/v1/chat/scheduled", { as: "usr_farhan" })).some((x) => x.id === due.id)).toBe(false);
    expect((await call("POST", "/api/internal/jobs/scheduled-messages", {})).status).toBe(404);
  });

  it("does not send when the author may no longer post, and tells them", async () => {
    const row = await schedule("usr_misbah", "ch_scriptor", { text: "schedfail too late", sendAt: soon() }, 201);
    await makeDue(row.id);
    await db().update(schema.conversations).set({ postLevel: "admin" }).where(eq(schema.conversations.id, "ch_scriptor"));
    try {
      await run();
    } finally {
      await db().update(schema.conversations).set({ postLevel: "member" }).where(eq(schema.conversations.id, "ch_scriptor"));
    }
    expect(await texts()).not.toContain("schedfail too late");
    const note = (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_misbah")).all()).find((n) => n.payload.title === "Your scheduled message was not sent");
    expect(note).toBeTruthy();
    expect((await json<Scheduled[]>("GET", "/api/v1/chat/scheduled", { as: "usr_misbah" })).some((x) => x.id === row.id)).toBe(false);
  });
});

describe("search filters", () => {
  const find = async (as: string, q: string) => (await json<ChatSearchHit[]>("GET", `/api/v1/conversations/search?q=${encodeURIComponent(q)}`, { as })).map((h) => h.message.text);

  it("narrows by author, channel, content and day, and still hides secret messages", async () => {
    await send("usr_misbah", "ch_scriptor", { text: "filtermark plain note" });
    await send("usr_farhan", "ch_scriptor", { text: "filtermark see https://example.com/spec" });
    await send("usr_farhan", "ch_scriptor", { text: "filtermark urgent one", urgent: true });
    await send("usr_misbah", "ch_scriptor", { text: "filtermark hidden", secretTo: ["usr_farhan"] });

    const all = await find("usr_rafi", "filtermark");
    expect(all).toEqual(expect.arrayContaining(["filtermark plain note", "filtermark see https://example.com/spec"]));
    expect(all).not.toContain("filtermark hidden");

    expect(await find("usr_rafi", "filtermark from:farhan")).toEqual(expect.arrayContaining(["filtermark urgent one"]));
    expect(await find("usr_rafi", "filtermark from:farhan")).not.toContain("filtermark plain note");
    expect(await find("usr_rafi", "filtermark has:link")).toEqual(["filtermark see https://example.com/spec"]);
    expect(await find("usr_rafi", "filtermark is:urgent")).toEqual(["filtermark urgent one"]);
    expect(await find("usr_rafi", "filtermark in:scriptor")).toContain("filtermark plain note");
    expect(await find("usr_rafi", "filtermark in:nosuchchannel")).toEqual([]);
    expect(await find("usr_rafi", "filtermark from:nobodyhere")).toEqual([]);
    expect(await find("usr_rafi", "filtermark before:2000-01-01")).toEqual([]);
    expect(await find("usr_rafi", "filtermark after:2000-01-01")).toContain("filtermark plain note");
    // The author of a secret message finds it; someone outside its audience does not.
    expect(await find("usr_misbah", "filtermark from:misbah")).toContain("filtermark hidden");
    expect(await find("usr_rafi", "filtermark from:misbah")).not.toContain("filtermark hidden");
  });

  it("accepts filters alone, but not a single stray letter", async () => {
    expect((await call("GET", "/api/v1/conversations/search?q=is%3Aurgent", { as: "usr_rafi" })).status).toBe(200);
    expect((await call("GET", "/api/v1/conversations/search?q=has%3Afile+a", { as: "usr_rafi" })).status).toBe(400);
  });
});

describe("user groups", () => {
  type Group = { id: string; name: string; handle: string; memberIds: string[]; createdBy: string };
  const kindsFor = async (userId: string, marker: string) =>
    (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, userId)).all()).filter((n) => JSON.stringify(n.payload).includes(marker)).map((n) => n.kind);
  const make = (as: string, body: Record<string, unknown>, status?: number) => json<Group>("POST", "/api/v1/chat/groups", { as, body, ...(status ? { status } : {}) });

  it("lets anyone make and change a group, keeps the handle unique, and audits each change", async () => {
    const made = await make("usr_misbah", { name: "Test leads", handle: "Testleads", memberIds: ["usr_farhan", "usr_rafi", "usr_farhan"] }, 201);
    expect(made).toMatchObject({ name: "Test leads", handle: "testleads", createdBy: "usr_misbah" });
    expect([...made.memberIds].sort()).toEqual(["usr_farhan", "usr_rafi"]);
    expect((await json<Group[]>("GET", "/api/v1/chat/groups", { as: "usr_nadia" })).some((x) => x.id === made.id)).toBe(true);
    expect((await call("POST", "/api/v1/chat/groups", { as: "usr_nadia", body: { name: "Again", handle: "testleads", memberIds: [] } })).status).toBe(409);
    expect((await call("POST", "/api/v1/chat/groups", { as: "usr_nadia", body: { name: "Me", handle: "farhan", memberIds: [] } })).status).toBe(409);
    expect((await call("POST", "/api/v1/chat/groups", { as: "usr_nadia", body: { name: "All", handle: "everyone", memberIds: [] } })).status).toBe(400);
    expect((await call("POST", "/api/v1/chat/groups", { as: "usr_nadia", body: { name: "Gone", handle: "gone-grp", memberIds: ["usr_jamal"] } })).status).toBe(400);
    const changed = await json<Group>("PATCH", `/api/v1/chat/groups/${made.id}`, { as: "usr_nadia", body: { memberIds: ["usr_farhan", "usr_ayesha"] } });
    expect([...changed.memberIds].sort()).toEqual(["usr_ayesha", "usr_farhan"]);
    expect((await call("PATCH", `/api/v1/chat/groups/${made.id}`, { as: "usr_nadia", body: {} })).status).toBe(400);
    expect((await call("DELETE", `/api/v1/chat/groups/${made.id}`, { as: "usr_nadia" })).status).toBe(204);
    expect((await json<Group[]>("GET", "/api/v1/chat/groups", { as: "usr_nadia" })).some((x) => x.id === made.id)).toBe(false);
    // The handle is free again once the group is deleted.
    await make("usr_nadia", { name: "Test leads", handle: "testleads", memberIds: [] }, 201);
    const audits = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, made.id)).all();
    expect(audits.map((a) => a.action).sort()).toEqual(["chat.group_changed", "chat.group_created", "chat.group_deleted"]);
  });

  it("notifies the members who can see the channel, nobody else, and respects secret messages", async () => {
    // Misbah and Farhan are in Scriptor; Nadia is not; Rafi is an Admin outside the channel's own member list.
    await make("usr_misbah", { name: "Mention crew", handle: "mentioncrew", memberIds: ["usr_farhan", "usr_nadia", "usr_imran"] }, 201);
    const sent = await send("usr_misbah", "ch_scriptor", { text: "groupmark hello @mentioncrew" });
    expect(sent.mentions.map((m) => m.id).sort()).toEqual(["usr_farhan", "usr_imran", "usr_nadia"]);
    expect(await kindsFor("usr_farhan", "groupmark")).toContain("mention");
    expect(await kindsFor("usr_nadia", "groupmark")).toEqual([]); // not in the project
    await send("usr_misbah", "ch_scriptor", { text: "groupsecret @mentioncrew", secretTo: ["usr_farhan"] });
    expect(await kindsFor("usr_farhan", "groupsecret")).toEqual(["mention"]);
    expect(await kindsFor("usr_imran", "groupsecret")).toEqual([]);
  });
});
