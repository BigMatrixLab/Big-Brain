import { schema } from "@big-brain/db";
import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import type { Meeting, MeetingActionItem, MeetingItemCardResult } from "@big-brain/types";
import { and, asc, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// Phase 3C of docs/01-product/connected-plan.md: meeting action items to cards.
//   Scriptor: Admin Lead usr_farhan, Members usr_misbah and usr_imran. usr_nadia is in Lab only, so she can be
//   invited to a Scriptor meeting (she sees it) but cannot add cards to the Scriptor board.
// Every test makes its own meeting, so the tests do not share action items.

const TANVIR = "usr_tanvir";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const IMRAN = "usr_imran";
const DAY = 86_400_000;

beforeAll(async () => {
  for (const [, seed] of seeds) await seedModule(seed);
});

/** A Dhaka wall-clock hour `days` from now. Always in the future, so nothing here expires. */
function future(days: number) {
  const day = dhakaDayKey(Date.now() + days * DAY);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return { start: dhakaToUtc(y, m, d, 10).toISOString(), end: dhakaToUtc(y, m, d, 11).toISOString(), day };
}

let seq = 0;
/** A project meeting needs member invitees, so Nadia (an outsider to Scriptor) is added as an invitee row afterwards. */
async function meeting(projectId: string | null, title = `Cards meeting ${(seq += 1)}`, inviteeIds = [MISBAH, IMRAN]): Promise<Meeting> {
  const t = future(3 + seq);
  const body = { title, start: t.start, end: t.end, kind: "in-person", place: "Meeting room", inviteeIds, ...(projectId ? {} : { entityId: null }) };
  const made = await json<Meeting>("POST", projectId ? `/api/v1/projects/${projectId}/meetings` : "/api/v1/meetings", { as: FARHAN, body });
  await db().insert(schema.meetingInvitees).values({ meetingId: made.id, userId: NADIA });
  return made;
}

const addItem = (m: Meeting, text: string, extra: Record<string, unknown> = {}) =>
  json<MeetingActionItem>("POST", `/api/v1/meetings/${m.id}/action-items`, { as: FARHAN, body: { text, ...extra } });
const convert = (as: string, m: Meeting, itemId: string, body?: Record<string, unknown>) =>
  call("POST", `/api/v1/meetings/${m.id}/action-items/${itemId}/card`, { as, ...(body ? { body } : {}) });
const convertAll = (as: string, m: Meeting) => call("POST", `/api/v1/meetings/${m.id}/action-items/cards`, { as });
const reread = (as: string, m: Meeting) => json<Meeting>("GET", `/api/v1/meetings/${m.id}`, { as });
const number = (reference: string) => Number(reference.split("-")[1]);

describe("make a card from one action item", () => {
  it("lets a project Member convert an item, with the assignee, due date, link and history", async () => {
    const m = await meeting("prj_scriptor", "Sprint planning");
    const due = future(20).day;
    const item = await addItem(m, "Fix the export timeout", { assigneeId: MISBAH, dueDate: due });
    const res = await convert(MISBAH, m, item.id);
    expect(res.status).toBe(201);
    const made = (await res.json()) as MeetingItemCardResult;
    expect(made).toMatchObject({ itemId: item.id, projectId: "prj_scriptor" });
    expect(made.reference).toMatch(/^SCR-\d+$/);

    const card = await db().select().from(schema.cards).where(eq(schema.cards.id, made.cardId)).get();
    expect(card).toMatchObject({ title: "Fix the export timeout", dueOn: due, projectId: "prj_scriptor", reference: made.reference, createdBy: MISBAH });
    expect(card?.description).toContain("Sprint planning");
    expect(card?.description).toContain(`/meetings/view/?id=${encodeURIComponent(m.id)}`);
    // The board's first lane, by position.
    const board = await db().select().from(schema.boards).where(eq(schema.boards.projectId, "prj_scriptor")).orderBy(asc(schema.boards.position)).get();
    const first = await db().select().from(schema.lists).where(eq(schema.lists.boardId, board!.id)).orderBy(asc(schema.lists.position)).get();
    expect(card?.listId).toBe(first?.id);
    const assignees = await db().select().from(schema.cardAssignees).where(eq(schema.cardAssignees.cardId, made.cardId)).all();
    expect(assignees.map((a) => a.userId)).toEqual([MISBAH]);
    const history = await db().select().from(schema.cardHistory).where(eq(schema.cardHistory.cardId, made.cardId)).all();
    expect(history.map((h) => h.kind)).toEqual(["card_created"]);
    const stored = await db().select().from(schema.meetingActionItems).where(eq(schema.meetingActionItems.id, item.id)).get();
    expect(stored?.cardId).toBe(made.cardId);

    // The item now shows its card, to the member and to an Admin.
    for (const as of [MISBAH, FARHAN]) {
      const seen = (await reread(as, m)).actionItems.find((i) => i.id === item.id);
      expect(seen?.card).toEqual({ id: made.cardId, reference: made.reference, projectId: "prj_scriptor" });
    }
  });

  it("lets an Admin and a Superadmin who are not project members convert", async () => {
    const m = await meeting("prj_monsoon", undefined, ["usr_ayesha"]);
    for (const as of ["usr_rafi", TANVIR]) {
      const item = await addItem(m, `Plan by ${as}`);
      const res = await convert(as, m, item.id);
      expect(res.status).toBe(201);
      expect(((await res.json()) as MeetingItemCardResult).reference).toMatch(/^MON/);
    }
  });

  it("leaves off an assignee who is not a member of the project", async () => {
    const m = await meeting("prj_scriptor");
    const item = await addItem(m, "Book the demo room", { assigneeId: NADIA });
    const made = (await (await convert(MISBAH, m, item.id)).json()) as MeetingItemCardResult;
    expect(await db().select().from(schema.cardAssignees).where(eq(schema.cardAssignees.cardId, made.cardId)).all()).toEqual([]);
  });

  it("refuses an invitee who is not in the project, and hides the card from them", async () => {
    const m = await meeting("prj_scriptor");
    const item = await addItem(m, "Outsider cannot convert");
    const refused = await convert(NADIA, m, item.id);
    expect(refused.status).toBe(403);
    const stored = await db().select().from(schema.meetingActionItems).where(eq(schema.meetingActionItems.id, item.id)).get();
    expect(stored?.cardId).toBeNull();
    expect((await reread(NADIA, m)).permissions.canMakeCards).toBe(false);
    expect((await reread(MISBAH, m)).permissions.canMakeCards).toBe(true);
    expect((await convertAll(NADIA, m)).status).toBe(403);
    // After a member converts, the outsider still sees the item but not the card.
    await convert(MISBAH, m, item.id);
    expect((await reread(NADIA, m)).actionItems[0]?.card).toBeNull();
    expect((await reread(MISBAH, m)).actionItems[0]?.card).not.toBeNull();
  });

  it("refuses a meeting without a project", async () => {
    const m = await meeting(null);
    const item = await addItem(m, "No board for this");
    const res = await convert(FARHAN, m, item.id);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toBe("This meeting has no project, so there is no board to add a card to.");
    expect((await convertAll(FARHAN, m)).status).toBe(400);
    expect((await reread(FARHAN, m)).permissions.canMakeCards).toBe(false);
  });

  it("gives 409 with the existing card when the item was already converted", async () => {
    const m = await meeting("prj_scriptor");
    const item = await addItem(m, "Only once");
    const made = (await (await convert(MISBAH, m, item.id)).json()) as MeetingItemCardResult;
    const again = await convert(FARHAN, m, item.id);
    expect(again.status).toBe(409);
    const error = ((await again.json()) as { error: { message: string; details: { cardId: string; reference: string } } }).error;
    expect(error.message).toContain(made.reference);
    expect(error.details).toMatchObject({ cardId: made.cardId, reference: made.reference });
    const cards = await db().select().from(schema.cards).where(eq(schema.cards.title, "Only once")).all();
    expect(cards).toHaveLength(1);
  });

  it("gives 404 for a removed item and for an unknown one", async () => {
    const m = await meeting("prj_scriptor");
    const item = await addItem(m, "Removed before converting");
    expect((await call("DELETE", `/api/v1/meetings/${m.id}/action-items/${item.id}`, { as: FARHAN })).status).toBe(204);
    expect((await convert(MISBAH, m, item.id)).status).toBe(404);
    expect((await convert(MISBAH, m, "mai_nothing")).status).toBe(404);
  });

  it("uses a chosen lane of the same project, and refuses another project's lane", async () => {
    const m = await meeting("prj_scriptor");
    const lanes = await db().select().from(schema.lists).innerJoin(schema.boards, eq(schema.boards.id, schema.lists.boardId)).where(eq(schema.boards.projectId, "prj_scriptor")).orderBy(asc(schema.lists.position)).all();
    const second = lanes[1]!.lists;
    const other = await db().select().from(schema.lists).innerJoin(schema.boards, eq(schema.boards.id, schema.lists.boardId)).where(eq(schema.boards.projectId, "prj_ledger")).get();
    const a = await addItem(m, "Into the second lane");
    const b = await addItem(m, "Into a foreign lane");
    expect((await convert(MISBAH, m, b.id, { listId: other!.lists.id })).status).toBe(400);
    const made = (await (await convert(MISBAH, m, a.id, { listId: second.id })).json()) as MeetingItemCardResult;
    expect((await db().select().from(schema.cards).where(eq(schema.cards.id, made.cardId)).get())?.listId).toBe(second.id);
  });

  it("trims a long item to the card title limit and keeps its words in the description", async () => {
    const m = await meeting("prj_scriptor");
    const long = `${"Review the export pipeline ".repeat(10)}end`.slice(0, 280);
    const item = await addItem(m, long);
    const made = (await (await convert(MISBAH, m, item.id)).json()) as MeetingItemCardResult;
    const card = await db().select().from(schema.cards).where(eq(schema.cards.id, made.cardId)).get();
    expect(card!.title.length).toBeLessThanOrEqual(200);
    expect(card!.description).toContain(long);
  });
});

describe("make cards from all action items", () => {
  it("converts only the items that are open, in order, with unique sequential references", async () => {
    const m = await meeting("prj_scriptor", "Retro");
    const done = await addItem(m, "Already a card");
    const removed = await addItem(m, "Removed item");
    const one = await addItem(m, "First new", { assigneeId: IMRAN, dueDate: future(15).day });
    const two = await addItem(m, "Second new");
    const three = await addItem(m, "Third new");
    const first = (await (await convert(MISBAH, m, done.id)).json()) as MeetingItemCardResult;
    await call("DELETE", `/api/v1/meetings/${m.id}/action-items/${removed.id}`, { as: FARHAN });

    const res = await convertAll(IMRAN, m);
    expect(res.status).toBe(201);
    const made = (await res.json()) as MeetingItemCardResult[];
    expect(made.map((c) => c.itemId)).toEqual([one.id, two.id, three.id]);
    expect(new Set(made.map((c) => c.cardId)).size).toBe(3);
    const numbers = made.map((c) => number(c.reference));
    expect(numbers).toEqual([number(first.reference) + 1, number(first.reference) + 2, number(first.reference) + 3]);

    const cards = await db().select().from(schema.cards).where(inArray(schema.cards.id, made.map((c) => c.cardId))).all();
    expect(cards.map((c) => c.title).sort()).toEqual(["First new", "Second new", "Third new"]);
    expect(new Set(cards.map((c) => c.listId)).size).toBe(1);
    const firstCard = cards.find((c) => c.title === "First new");
    expect(firstCard?.dueOn).toBe(future(15).day);
    const assignees = await db().select().from(schema.cardAssignees).where(eq(schema.cardAssignees.cardId, firstCard!.id)).all();
    expect(assignees.map((a) => a.userId)).toEqual([IMRAN]);
    const history = await db().select().from(schema.cardHistory).where(inArray(schema.cardHistory.cardId, made.map((c) => c.cardId))).all();
    expect(history).toHaveLength(3);
    // Positions run on in the lane, one after another.
    expect(new Set(cards.map((c) => c.position)).size).toBe(3);

    const seen = await reread(MISBAH, m);
    expect(seen.actionItems.filter((i) => i.card).map((i) => i.card!.reference)).toEqual([first.reference, ...made.map((c) => c.reference)]);
    // The removed item stayed as it was; a second call has nothing left to do.
    const removedRow = await db().select().from(schema.meetingActionItems).where(eq(schema.meetingActionItems.id, removed.id)).get();
    expect(removedRow?.cardId).toBeNull();
    expect(await (await convertAll(MISBAH, m)).json()).toEqual([]);
    // The project's next card number moved on past the last card, so the next card does not clash.
    const project = await db().select().from(schema.projects).where(eq(schema.projects.id, "prj_scriptor")).get();
    expect(project!.nextCardNumber).toBe(Math.max(...numbers) + 1);
  });

  it("makes 8 cards in one call, then the rest on the next", async () => {
    const now = Date.now();
    const seedItems = async (m: Meeting, count: number) => {
      const rows = Array.from({ length: count }, (_, i) => ({
        id: `mai_bulk_${m.id}_${i}`,
        meetingId: m.id,
        text: `Bulk ${m.id.slice(-6)} ${i}`,
        position: String(i).padStart(6, "0"),
        createdBy: FARHAN,
        createdAt: now,
        updatedAt: now,
      }));
      // D1 allows 100 bound parameters per query.
      for (let i = 0; i < rows.length; i += 8) await db().insert(schema.meetingActionItems).values(rows.slice(i, i + 8));
    };
    const m = await meeting("prj_scriptor");
    await seedItems(m, 11);
    const res = await convertAll(FARHAN, m);
    expect(res.status).toBe(201);
    const made = (await res.json()) as MeetingItemCardResult[];
    expect(made).toHaveLength(8);
    expect(made.map((c) => c.itemId)).toEqual(Array.from({ length: 8 }, (_, i) => `mai_bulk_${m.id}_${i}`));
    const rest = (await (await convertAll(FARHAN, m)).json()) as MeetingItemCardResult[];
    expect(rest).toHaveLength(3);
    const numbers = [...made, ...rest].map((c) => number(c.reference));
    expect(numbers).toEqual(numbers.map((_, i) => numbers[0]! + i));
    expect(new Set(numbers).size).toBe(11);
  });
});
