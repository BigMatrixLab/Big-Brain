import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { CardDetail, CardSummary } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Relief from a card: who may ask, until when, who answers, and who can read the reason.

const MISBAH = "usr_misbah"; // Member of Scriptor
const IMRAN = "usr_imran"; // Member of Scriptor
const KARIM = "usr_karim"; // Member of Scriptor
const FARHAN = "usr_farhan"; // Lead of Scriptor
const NADIA = "usr_nadia"; // not in Scriptor
const REASON = "I am away at the client's office all week.";
const day = (n: number) => dhakaDayKey(Date.now() + n * 86_400_000);

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
});

/** A card in To do, with `to` assigned by `by`. */
async function card(by: string, to: string, dueOn: string | null = day(5)): Promise<string> {
  const lane = (await db().select().from(schema.lists).innerJoin(schema.boards, eq(schema.boards.id, schema.lists.boardId)).where(eq(schema.boards.projectId, "prj_scriptor")).all()).find((r) => /to do/i.test(r.lists.name))!.lists;
  const made = (await (await call("POST", `/api/v1/lists/${lane.id}/cards`, { as: by, body: { title: "Relief test" } })).json()) as CardSummary;
  await json("PATCH", `/api/v1/cards/${made.id}`, { as: by, body: { assigneeIds: [to], ...(dueOn ? { dueOn } : {}) } });
  return made.id;
}
const detail = (as: string, id: string) => json<CardDetail>("GET", `/api/v1/cards/${id}`, { as });
const ask = (as: string, id: string, reason = REASON) => call("POST", `/api/v1/cards/${id}/relief`, { as, body: { reason } });
const answer = (as: string, id: string, request: string, body: object) => call("POST", `/api/v1/cards/${id}/relief/${request}/answer`, { as, body });
const notices = (userId: string, kind: "relief_requested" | "relief_answered" | "card_assigned", id: string) =>
  db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, kind))).all()
    .then(async (rows) => { const { ref } = await detail(FARHAN, id); return rows.filter((n) => JSON.stringify(n.payload).includes(`card=${ref}"`)); });

describe("asking", () => {
  it("tells the person who assigned them, even a Member, who gives the card to someone else", async () => {
    const id = await card(IMRAN, MISBAH);
    const before = await detail(MISBAH, id);
    expect(before.relief).toMatchObject({ applies: true, requests: [] });
    expect((await ask(MISBAH, id)).status).toBe(201);
    expect(await notices(IMRAN, "relief_requested", id)).toHaveLength(1);
    expect(await notices(FARHAN, "relief_requested", id)).toHaveLength(0);
    const seen = (await detail(IMRAN, id)).relief.requests;
    expect(seen).toMatchObject([{ reason: REASON, canAnswer: true, person: { id: MISBAH } }]);
    // Still on the card until it is answered; the reason is not for everyone.
    expect((await detail(KARIM, id)).relief.requests).toEqual([]);
    expect(JSON.stringify(await detail(KARIM, id))).not.toContain(REASON);
    expect((await detail(MISBAH, id)).assignees.map((a) => a.id)).toEqual([MISBAH]);
    expect((await answer(KARIM, id, seen[0]!.id, { relieve: true })).status).toBe(403);
    expect((await answer(MISBAH, id, seen[0]!.id, { relieve: true })).status).toBe(403);
    expect((await answer(IMRAN, id, seen[0]!.id, { relieve: true, assignTo: NADIA })).status).toBe(400);
    expect((await answer(IMRAN, id, seen[0]!.id, { relieve: true, assignTo: KARIM })).status).toBe(200);
    const after = await detail(KARIM, id);
    expect(after.assignees.map((a) => a.id)).toEqual([KARIM]);
    expect(after.relief.applies).toBe(true);
    expect(await notices(MISBAH, "relief_answered", id)).toHaveLength(1);
    expect(await notices(KARIM, "card_assigned", id)).toHaveLength(1);
    expect(after.history.map((h) => h.summary)).toEqual(expect.arrayContaining(["asked to be relieved from this card"]));
    expect((await answer(IMRAN, id, seen[0]!.id, { relieve: false })).status).toBe(409);
  });

  it("needs a reason, one request at a time, and can be withdrawn or declined and asked again", async () => {
    const id = await card(FARHAN, MISBAH, null);
    expect((await ask(MISBAH, id, "  busy  ")).status).toBe(400);
    expect((await ask(MISBAH, id)).status).toBe(201);
    expect((await ask(MISBAH, id)).status).toBe(409);
    expect((await call("DELETE", `/api/v1/cards/${id}/relief`, { as: MISBAH })).status).toBe(200);
    expect((await ask(MISBAH, id)).status).toBe(201);
    const [request] = (await detail(FARHAN, id)).relief.requests;
    expect((await answer(FARHAN, id, request!.id, { relieve: false })).status).toBe(200);
    const after = await detail(MISBAH, id);
    expect(after.assignees.map((a) => a.id)).toEqual([MISBAH]);
    expect(after.relief.requests).toEqual([]);
    expect((await ask(MISBAH, id)).status).toBe(201);
  });

  it("is refused from 24 hours before the due time, but a request made before can still be answered", async () => {
    const id = await card(FARHAN, MISBAH);
    expect((await ask(MISBAH, id)).status).toBe(201);
    await json("PATCH", `/api/v1/cards/${id}`, { as: FARHAN, body: { dueOn: day(0) } });
    const [request] = (await detail(FARHAN, id)).relief.requests;
    expect((await answer(FARHAN, id, request!.id, { relieve: true })).status).toBe(200);
    expect((await detail(FARHAN, id)).assignees).toEqual([]);

    const late = await card(FARHAN, MISBAH, day(0));
    const res = await ask(MISBAH, late);
    expect(res.status).toBe(409);
    expect(await res.text()).toContain("PoNR reached");
  });

  it("is not for people who assigned themselves, manage the project, are not assigned or not in the project", async () => {
    const own = await card(MISBAH, MISBAH);
    expect((await detail(MISBAH, own)).relief.applies).toBe(false);
    expect((await ask(MISBAH, own)).status).toBe(409);
    const lead = await card(MISBAH, FARHAN);
    expect((await ask(FARHAN, lead)).status).toBe(409);
    expect((await ask(IMRAN, lead)).status).toBe(409);
    expect((await ask(NADIA, lead)).status).toBe(403);
    expect((await call("POST", `/api/v1/cards/${lead}/relief`, { body: { reason: REASON } })).status).toBe(401);
  });
});

describe("the card form", () => {
  it("does not let someone take themselves off a card another person gave them", async () => {
    const id = await card(FARHAN, MISBAH);
    expect((await call("PATCH", `/api/v1/cards/${id}`, { as: MISBAH, body: { assigneeIds: [] } })).status).toBe(409);
    const own = await card(MISBAH, MISBAH);
    expect((await call("PATCH", `/api/v1/cards/${own}`, { as: MISBAH, body: { assigneeIds: [] } })).status).toBe(200);
  });

  it("closes an open request when a Lead changes the assignees", async () => {
    const id = await card(FARHAN, MISBAH);
    await ask(MISBAH, id);
    await json("PATCH", `/api/v1/cards/${id}`, { as: FARHAN, body: { assigneeIds: [KARIM] } });
    await json("PATCH", `/api/v1/cards/${id}`, { as: FARHAN, body: { assigneeIds: [KARIM, MISBAH] } });
    expect((await detail(FARHAN, id)).relief.requests).toEqual([]);
  });

  it("tells the Lead and Overseer when it is not known who assigned the person", async () => {
    const id = await card(IMRAN, MISBAH);
    await db().update(schema.cardAssignees).set({ assignedBy: null }).where(eq(schema.cardAssignees.cardId, id));
    expect((await ask(MISBAH, id)).status).toBe(201);
    expect(await notices(FARHAN, "relief_requested", id)).toHaveLength(1);
    expect(await notices(IMRAN, "relief_requested", id)).toHaveLength(0);
  });
});
