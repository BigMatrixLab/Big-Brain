import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import type { CardDetail, CardSummary, ChannelGroups, ChatMessagePage, ChatMessageRecord, ProjectNote } from "@big-brain/types";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as meetingsSeed } from "../src/modules/meetings/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, json, seedModule, seedPeople } from "./helpers";

// Project activity as event lines in the project's channel (#scriptor): who did what, in order. Event lines notify
// nobody and leave unread counts alone. Misbah is a Member of Scriptor, Farhan its Lead, Imran a Member.

const CHANNEL = "ch_scriptor";
const MISBAH = "usr_misbah";
const FARHAN = "usr_farhan";
const IMRAN = "usr_imran";

async function lines(as = IMRAN): Promise<ChatMessageRecord[]> {
  const page = await json<ChatMessagePage>("GET", `/api/v1/conversations/${CHANNEL}/messages`, { as });
  return page.items.filter((m) => m.kind === "system" && m.systemEvent === "activity");
}
const last = async () => (await lines()).at(-1);
async function unread(as: string): Promise<number> {
  const g = await json<ChannelGroups>("GET", "/api/v1/conversations", { as });
  return [...g.projects, ...g.company, ...g.private, ...g.direct].find((c) => c.id === CHANNEL)?.unreadCount ?? 0;
}

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
  await seedModule(meetingsSeed);
});

describe("project activity in the project channel", () => {
  it("names who made a card, as an event line that leaves unread counts alone", async () => {
    const before = await unread(IMRAN);
    const card = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_1/cards", { as: MISBAH, body: { title: "Activity line card" }, status: 201 });
    const line = await last();
    expect(line).toMatchObject({ kind: "system", systemEvent: "activity", author: null });
    expect(line?.text).toMatch(new RegExp(`^Misbah Khan created ${card.ref} in `));
    expect(await unread(IMRAN)).toBe(before);
  });

  it("joins one person's edits to one card into one line, and keeps others apart", async () => {
    const card = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_1/cards", { as: MISBAH, body: { title: "Edit me" }, status: 201 });
    const count = (await lines()).length;
    await json<CardDetail>("PATCH", `/api/v1/cards/${card.id}`, { as: MISBAH, body: { dueOn: "2099-01-20" } });
    await json<CardDetail>("PATCH", `/api/v1/cards/${card.id}`, { as: MISBAH, body: { title: "Edit me, renamed" } });
    const merged = await lines();
    expect(merged).toHaveLength(count + 1);
    expect(merged.at(-1)?.text).toBe(`Misbah Khan updated ${card.ref}: set the due date to Tue 20 Jan 2099; renamed it to Edit me, renamed`);
    expect(merged.at(-1)?.editedAt).toBeNull();

    // Somebody else's edit to the same card is its own line, and after it Misbah's next edit starts a new one.
    await json<CardDetail>("PATCH", `/api/v1/cards/${card.id}`, { as: FARHAN, body: { description: "Notes from Farhan" } });
    await json<CardDetail>("PATCH", `/api/v1/cards/${card.id}`, { as: MISBAH, body: { dueOn: "2099-01-21" } });
    const after = await lines();
    expect(after).toHaveLength(count + 3);
    expect(after.at(-2)?.text).toBe(`Farhan Mahmud updated ${card.ref}: updated the description`);
    expect(after.at(-1)?.text).toBe(`Misbah Khan updated ${card.ref}: set the due date to Wed 21 Jan 2099`);
  });

  it("covers moving and archiving a card, files, notes and meetings", async () => {
    const card = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_1/cards", { as: MISBAH, body: { title: "Move me" }, status: 201 });
    await json("POST", `/api/v1/cards/${card.id}/move`, { as: MISBAH, body: { listId: "lane_scriptor_2", position: 0 } });
    expect((await last())?.text).toMatch(new RegExp(`^Misbah Khan moved ${card.ref} from .+ to .+$`));
    await call("DELETE", `/api/v1/cards/${card.id}`, { as: MISBAH });
    expect((await last())?.text).toBe(`Misbah Khan archived ${card.ref}`);

    await json<ProjectNote>("POST", "/api/v1/projects/prj_scriptor/notes", { as: MISBAH, body: { title: "Release checklist", body: "Steps." }, status: 201 });
    expect((await last())?.text).toBe('Misbah Khan added the note "Release checklist" to Notes');
    // A note only some people may see is not announced.
    const count = (await lines()).length;
    await json<ProjectNote>("POST", "/api/v1/projects/prj_scriptor/notes", { as: MISBAH, body: { title: "Private plan", body: "Shh.", visibleTo: [FARHAN] }, status: 201 });
    expect(await lines()).toHaveLength(count);

    const day = dhakaDayKey(Date.now() + 3 * 86_400_000);
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    await json("POST", "/api/v1/projects/prj_scriptor/meetings", {
      as: FARHAN,
      body: { title: "Sprint planning", start: dhakaToUtc(y, m, d, 10).toISOString(), end: dhakaToUtc(y, m, d, 11).toISOString(), kind: "in-person", place: "Lab", inviteeIds: [MISBAH] },
    });
    expect((await last())?.text).toMatch(/^Farhan Mahmud scheduled the meeting "Sprint planning" for .+, 10:00 AM BST$/);
  });
});
