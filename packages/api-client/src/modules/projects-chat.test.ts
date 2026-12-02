import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockChat } from "./chat";
import { resetMockProjects } from "./projects";

// The card-to-chat and chat-to-card mocks (docs/01-product/connected-plan.md, Phase 3) follow the server's rules.
//   Scriptor: Admin Lead usr_farhan, Member usr_misbah, channel ch_scriptor. usr_nadia is in neither Scriptor nor Ledger.
//   Misbah is also in Ledger (ch_ledger). ch_devops is private to Farhan, Misbah and Imran.

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });

beforeEach(() => {
  resetMockProjects();
  resetMockChat();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

async function firstCard() {
  const project = await api.projects.get("prj_scriptor");
  const board = await api.projects.board(project.boards[0]!.id);
  return { board, card: board.cards[0]!, lane: board.lanes[0]! };
}

describe("chat to card mock", () => {
  it("stores the source and shows it on the card with the channel name", async () => {
    const { board, lane } = await firstCard();
    const message = await api.chat.send("ch_scriptor", { text: "Export hangs on big files" });
    const made = await api.projects.createCard(board.id, {
      laneId: lane.id,
      title: "Export hangs",
      description: "Export hangs on big files\n\nFrom a chat message: /chat/",
      source: { conversationId: "ch_scriptor", messageId: message.id },
    });
    const detail = await api.projects.card(made.id);
    expect(detail.source).toEqual({ conversationId: "ch_scriptor", conversationName: "scriptor", messageId: message.id });
    expect(detail.description).toContain("Export hangs on big files");
  });

  it("has no source on a plain card", async () => {
    const { board, lane } = await firstCard();
    const made = await api.projects.createCard(board.id, { laneId: lane.id, title: "Plain" });
    expect((await api.projects.card(made.id)).source).toBeNull();
  });

  it("refuses a conversation the person cannot read, and a channel of another project", async () => {
    const { board, lane } = await firstCard();
    await expect(api.projects.createCard(board.id, { laneId: lane.id, title: "x", source: { conversationId: "ch_lab_hiring", messageId: "m" } })).rejects.toMatchObject({ code: "forbidden", status: 403 });
    await expect(api.projects.createCard(board.id, { laneId: lane.id, title: "x", source: { conversationId: "ch_ledger", messageId: "m" } })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.projects.createCard(board.id, { laneId: lane.id, title: "x", source: { conversationId: "ch_general", messageId: "m" } })).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("card to chat mock", () => {
  it("Discuss posts the reference, title and a link to the project channel as the viewer", async () => {
    const { card } = await firstCard();
    const result = await api.projects.discussCard("prj_scriptor", card.id);
    expect(result.conversationId).toBe("ch_scriptor");
    const page = await api.chat.messages("ch_scriptor");
    const message = page.items.find((m) => m.id === result.messageId);
    expect(message?.author?.id).toBe("usr_misbah");
    expect(message?.text).toBe(`${card.ref} ${card.title}\n/projects/board/?id=prj_scriptor&card=${card.ref}`);
  });

  it("lists the channel's messages that name the card, whole references only, at most 10", async () => {
    const { card } = await firstCard();
    await api.chat.send("ch_scriptor", { text: `Started on ${card.ref} this morning` });
    await api.chat.send("ch_scriptor", { text: `${card.ref}0 is another card, and X${card.ref} is nothing` });
    for (let i = 0; i < 12; i++) await api.chat.send("ch_scriptor", { text: `Note ${i} about ${card.ref.toLowerCase()}` });
    const mentions = await api.projects.cardMentions("prj_scriptor", card.id);
    expect(mentions).toHaveLength(10);
    expect(mentions.every((m) => m.conversationId === "ch_scriptor" && m.conversationName === "scriptor" && m.author?.id === "usr_misbah")).toBe(true);
    expect(mentions.some((m) => m.excerpt.startsWith("Started on"))).toBe(false);
    expect(mentions.every((m) => !m.excerpt.includes(`${card.ref}0`))).toBe(true);
    const sorted = [...mentions].sort((a, b) => b.at.localeCompare(a.at));
    expect(mentions.map((m) => m.messageId)).toEqual(sorted.map((m) => m.messageId));
  });

  it("is empty when nothing mentions the card", async () => {
    const { card } = await firstCard();
    expect(await api.projects.cardMentions("prj_scriptor", card.id)).toEqual([]);
  });

  it("is for members, Admins and Superadmins: an outsider is forbidden, a card of another project is not found", async () => {
    const { card } = await firstCard();
    for (const id of ["usr_farhan", "usr_rafi", "usr_tanvir"]) {
      as(id);
      await expect(api.projects.cardMentions("prj_scriptor", card.id), id).resolves.toBeInstanceOf(Array);
      await expect(api.projects.discussCard("prj_scriptor", card.id), id).resolves.toMatchObject({ conversationId: "ch_scriptor" });
    }
    as("usr_nadia");
    await expect(api.projects.cardMentions("prj_scriptor", card.id)).rejects.toMatchObject({ code: "forbidden", status: 403 });
    await expect(api.projects.discussCard("prj_scriptor", card.id)).rejects.toMatchObject({ code: "forbidden", status: 403 });
    as("usr_misbah");
    await expect(api.projects.cardMentions("prj_ledger", card.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(api.projects.cardMentions("prj_scriptor", "crd_nope")).rejects.toMatchObject({ code: "not_found" });
  });
});
