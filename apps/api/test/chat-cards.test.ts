import { schema } from "@big-brain/db";
import type { CardChatMention, CardDetail, CardDiscussResult, CardSummary, ChatMessagePage, ChatMessageRecord } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// Phase 3B of docs/01-product/connected-plan.md: chat to card (a card made from a message), card to chat
// (Discuss and the card's chat mentions). Messages live in Durable Objects; the tests go through the Worker.
//   Scriptor: Admin Lead usr_farhan, Member usr_misbah, channel ch_scriptor; Misbah is also in Ledger (ch_ledger).
//   usr_nadia is in neither project. ch_lab_hiring is private to Monir, Ayesha and Tahmina.
// Each test uses its own texts: the Durable Objects are shared by the whole file.

const TANVIR = "usr_tanvir";
const RAFI = "usr_rafi";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";

beforeAll(async () => {
  for (const [, seed] of seeds) await seedModule(seed);
});

const post = (as: string, channel: string, text: string) =>
  json<ChatMessageRecord>("POST", `/api/v1/conversations/${channel}/messages`, { as, body: { text } });
const create = (as: string, body: Record<string, unknown>, lane = "lane_scriptor_1") => call("POST", `/api/v1/lists/${lane}/cards`, { as, body });
const discuss = (as: string, project: string, card: string) => call("POST", `/api/v1/projects/${project}/cards/${card}/discuss`, { as });
const mentions = (as: string, project: string, card: string) => call("GET", `/api/v1/projects/${project}/cards/${card}/mentions`, { as });

describe("chat to card", () => {
  it("makes a card from a message in the project's own channel and shows the source on the card", async () => {
    const message = await post(MISBAH, "ch_scriptor", "Export hangs after 30 seconds on big files");
    const res = await create(MISBAH, {
      title: "Export hangs on big files",
      description: `Export hangs after 30 seconds on big files\n\n/chat/?c=ch_scriptor&m=${message.id}`,
      source: { conversationId: "ch_scriptor", messageId: message.id },
    });
    expect(res.status).toBe(201);
    const made = (await res.json()) as CardSummary;
    const detail = await json<CardDetail>("GET", `/api/v1/cards/${made.ref}`, { as: MISBAH });
    expect(detail.source).toEqual({ conversationId: "ch_scriptor", conversationName: "scriptor", messageId: message.id });
    expect(detail.description).toContain(message.id);
    // A person who can open the project sees it too; a card made without a source has none.
    expect((await json<CardDetail>("GET", `/api/v1/cards/${made.ref}`, { as: RAFI })).source?.messageId).toBe(message.id);
    const plain = (await (await create(MISBAH, { title: "No source here" })).json()) as CardSummary;
    expect((await json<CardDetail>("GET", `/api/v1/cards/${plain.ref}`, { as: MISBAH })).source).toBeNull();
    const row = await db().select().from(schema.cards).where(eq(schema.cards.id, made.id)).get();
    expect(row).toMatchObject({ sourceConversationId: "ch_scriptor", sourceMessageId: message.id });
  });

  it("writes the card history in the same batch", async () => {
    const message = await post(MISBAH, "ch_scriptor", "Dark mode flickers on the settings page");
    const made = (await (await create(MISBAH, { title: "Dark mode flicker", source: { conversationId: "ch_scriptor", messageId: message.id } })).json()) as CardSummary;
    const history = await db().select().from(schema.cardHistory).where(eq(schema.cardHistory.cardId, made.id)).all();
    expect(history.map((h) => h.kind)).toEqual(["card_created"]);
  });

  it("refuses a conversation the person cannot read", async () => {
    const res = await create(MISBAH, { title: "Sneaky", source: { conversationId: "ch_lab_hiring", messageId: "ch_lab_hiring.01ABC" } });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("forbidden");
    expect((await create(MISBAH, { title: "Missing", source: { conversationId: "ch_nope", messageId: "ch_nope.01ABC" } })).status).toBe(403);
  });

  it("refuses a channel of another project, even one the person can read", async () => {
    const own = await create(MISBAH, { title: "From Ledger", source: { conversationId: "ch_ledger", messageId: "ch_ledger.01ABC" } });
    expect(own.status).toBe(400);
    expect(((await own.json()) as { error: { code: string } }).error.code).toBe("invalid_input");
    // An Admin reads every project channel, and the rule still holds.
    expect((await create(RAFI, { title: "From Monsoon", source: { conversationId: "ch_monsoon", messageId: "ch_monsoon.01ABC" } })).status).toBe(400);
    // A company channel is readable but not the project's.
    expect((await create(MISBAH, { title: "From General", source: { conversationId: "ch_general", messageId: "ch_general.01ABC" } })).status).toBe(400);
  });

  it("refuses a message id that does not belong to the conversation", async () => {
    const res = await create(MISBAH, { title: "Mismatch", source: { conversationId: "ch_scriptor", messageId: "ch_ledger.01ABC" } });
    expect(res.status).toBe(400);
  });

  it("shows no channel name once the person can no longer read the conversation", async () => {
    const message = await post(MISBAH, "ch_scriptor", "Please check the logo contrast on the sign-in page");
    const made = (await (await create(MISBAH, { title: "Logo contrast", source: { conversationId: "ch_scriptor", messageId: message.id } })).json()) as CardSummary;
    await db().update(schema.conversationMembers).set({ leftAt: Date.now() }).where(eq(schema.conversationMembers.userId, MISBAH)).run();
    const detail = await json<CardDetail>("GET", `/api/v1/cards/${made.ref}`, { as: MISBAH });
    expect(detail.source).toEqual({ conversationId: "ch_scriptor", conversationName: null, messageId: message.id });
    // Admins still read it.
    expect((await json<CardDetail>("GET", `/api/v1/cards/${made.ref}`, { as: TANVIR })).source?.conversationName).toBe("scriptor");
    await db().update(schema.conversationMembers).set({ leftAt: null }).where(eq(schema.conversationMembers.userId, MISBAH)).run();
  });

  it("keeps the old create working: title only, nothing else required", async () => {
    expect((await create(MISBAH, { title: "Plain card" })).status).toBe(201);
    expect((await create(NADIA, { title: "Outsider" })).status).toBe(403);
  });
});

describe("card to chat: Discuss", () => {
  it("posts the card reference, title and a link to the project channel as the person", async () => {
    const result = await json<CardDiscussResult>("POST", "/api/v1/projects/prj_scriptor/cards/crd_scr43/discuss", { as: MISBAH });
    expect(result.conversationId).toBe("ch_scriptor");
    expect(result.messageId.startsWith("ch_scriptor.")).toBe(true);
    const page = await json<ChatMessagePage>("GET", "/api/v1/conversations/ch_scriptor/messages", { as: FARHAN });
    const message = page.items.find((m) => m.id === result.messageId);
    expect(message?.author?.id).toBe(MISBAH);
    expect(message?.text).toMatch(/^SCR-43 .+\n\/projects\/board\/\?id=prj_scriptor&card=SCR-43$/);
  });

  it("works by reference, and for an Admin and a Superadmin outside the project", async () => {
    expect((await discuss(FARHAN, "prj_scriptor", "SCR-43")).status).toBe(200);
    expect((await discuss(RAFI, "prj_scriptor", "crd_scr43")).status).toBe(200);
    expect((await discuss(TANVIR, "prj_scriptor", "crd_scr43")).status).toBe(200);
  });

  it("refuses an outsider, a stranger to the card, and a missing card or project", async () => {
    expect((await discuss(NADIA, "prj_scriptor", "crd_scr43")).status).toBe(403);
    expect((await call("POST", "/api/v1/projects/prj_scriptor/cards/crd_scr43/discuss")).status).toBe(401);
    expect((await discuss(MISBAH, "prj_scriptor", "crd_nope")).status).toBe(404);
    expect((await discuss(MISBAH, "prj_nope", "crd_scr43")).status).toBe(404);
    // A real card, but of another project.
    const other = await db().select().from(schema.cards).where(eq(schema.cards.projectId, "prj_ledger")).get();
    expect(other).toBeTruthy();
    expect((await discuss(MISBAH, "prj_scriptor", other!.id)).status).toBe(404);
  });
});

describe("card to chat: mentions", () => {
  beforeAll(async () => {
    await post(MISBAH, "ch_scriptor", "Started on SCR-44 this morning");
    await post(FARHAN, "ch_scriptor", "SCR-4 is a different card, and so is SCR-440 or XSCR-44");
    await post(MISBAH, "ch_scriptor", "scr-44 is blocked on the design review, see (SCR-44).");
    await post(MISBAH, "ch_ledger", "SCR-44 is not in this channel");
  });

  it("lists the project channel's messages that name the card, whole references only, newest first", async () => {
    for (const as of [MISBAH, FARHAN, RAFI, TANVIR]) {
      const body = await json<CardChatMention[]>("GET", "/api/v1/projects/prj_scriptor/cards/SCR-44/mentions", { as });
      expect(body.map((m) => m.excerpt), as).toEqual(["scr-44 is blocked on the design review, see (SCR-44).", "Started on SCR-44 this morning"]);
      expect(body[0]).toMatchObject({ conversationId: "ch_scriptor", conversationName: "scriptor", author: { id: MISBAH, name: "Misbah Khan" } });
      expect(body[0]?.messageId.startsWith("ch_scriptor.")).toBe(true);
      expect(Date.parse(body[0]?.at ?? "")).toBeGreaterThanOrEqual(Date.parse(body[1]?.at ?? ""));
    }
  });

  it("returns at most 10, and an empty list when nothing mentions the card", async () => {
    for (let i = 0; i < 12; i++) await post(FARHAN, "ch_scriptor", `Note ${i} about SCR-45`);
    expect((await json<CardChatMention[]>("GET", "/api/v1/projects/prj_scriptor/cards/SCR-45/mentions", { as: MISBAH })).length).toBe(10);
    expect(await json<CardChatMention[]>("GET", "/api/v1/projects/prj_scriptor/cards/SCR-46/mentions", { as: MISBAH })).toEqual([]);
  });

  it("shortens a long message to a one-line excerpt around the reference", async () => {
    const long = `${"Context sentence. ".repeat(20)}\nThe fix for SCR-47 is ready.\n${"More words here. ".repeat(20)}`;
    await post(FARHAN, "ch_scriptor", long);
    const [hit] = await json<CardChatMention[]>("GET", "/api/v1/projects/prj_scriptor/cards/SCR-47/mentions", { as: MISBAH });
    expect(hit?.excerpt).toContain("SCR-47");
    expect(hit?.excerpt).not.toContain("\n");
    expect(hit?.excerpt.length).toBeLessThanOrEqual(146);
  });

  it("refuses an outsider and anyone signed out, and 404s a missing card or project", async () => {
    expect((await mentions(NADIA, "prj_scriptor", "SCR-44")).status).toBe(403);
    expect((await call("GET", "/api/v1/projects/prj_scriptor/cards/SCR-44/mentions")).status).toBe(401);
    expect((await mentions(MISBAH, "prj_scriptor", "SCR-9999")).status).toBe(404);
    expect((await mentions(TANVIR, "prj_nope", "SCR-44")).status).toBe(404);
    expect((await mentions(MISBAH, "prj_ledger", "SCR-44")).status).toBe(404);
  });
});

describe("card links", () => {
  type Link = { reference: string; title: string; projectId: string; projectName: string; listName: string; done: boolean };
  const lookup = (as: string, refs: string) => json<Link[]>("GET", `/api/v1/cards/lookup?refs=${encodeURIComponent(refs)}`, { as });

  it("gives the title and place of cards the person can open, and nothing for the rest", async () => {
    const made = (await (await create(FARHAN, { title: "Linkcheck export dialog" })).json()) as CardSummary;
    const asMember = await lookup(MISBAH, `${made.ref.toLowerCase()},NOPE-1,bad ref`);
    expect(asMember).toHaveLength(1);
    expect(asMember[0]).toMatchObject({ reference: made.ref, title: "Linkcheck export dialog", projectId: "prj_scriptor", done: false });
    expect(asMember[0]?.listName).toBeTruthy();
    // Someone outside the project learns nothing, not even that the card exists. An Admin can open every project.
    expect(await lookup(NADIA, made.ref)).toEqual([]);
    expect((await lookup(RAFI, made.ref)).map((l) => l.reference)).toEqual([made.ref]);
    expect(await lookup(MISBAH, "")).toEqual([]);
  });
});
