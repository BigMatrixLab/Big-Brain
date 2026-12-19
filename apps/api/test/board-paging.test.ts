import type { Board, CardSummary, LaneCardsPage } from "@big-brain/types";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, json, seedModule, seedPeople } from "./helpers";

// "Load more" on boards: the board can send only the first N cards of each lane, and a lane's next pages come from
// /v1/lists/:id/cards. Scriptor's "To do" lane (lane_scriptor_1) gets 25 extra cards here.

const LANE = "lane_scriptor_1";
const MEMBER = "usr_misbah";
const ADMIN = "usr_farhan";
const OUTSIDER = "usr_nadia";
let inLane = 0;

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  for (let i = 0; i < 25; i++) {
    await json<CardSummary>("POST", `/api/v1/lists/${LANE}/cards`, { as: MEMBER, body: { title: `Paging card ${i}` }, status: 201 });
  }
  const board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: MEMBER });
  inLane = board.cards.filter((c) => c.laneId === LANE).length;
});

describe("board paging", () => {
  it("sends every card when perLane is left out, with the lane totals", async () => {
    const board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: MEMBER });
    expect(board.laneTotals[LANE]).toBe(inLane);
    expect(inLane).toBeGreaterThanOrEqual(25);
    expect(board.cards.length).toBe(Object.values(board.laneTotals).reduce((a, b) => a + b, 0));
  });

  it("sends only the first N cards of each lane with perLane, and still counts them all", async () => {
    const board = await json<Board>("GET", "/api/v1/boards/brd_scriptor?perLane=20", { as: MEMBER });
    expect(board.cards.filter((c) => c.laneId === LANE)).toHaveLength(20);
    expect(board.laneTotals[LANE]).toBe(inLane);
    for (const lane of board.lanes) {
      expect(board.cards.filter((c) => c.laneId === lane.id).length).toBeLessThanOrEqual(20);
    }
  });

  it("returns the next page of a lane in order, without overlap", async () => {
    const full = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: MEMBER });
    const order = full.cards.filter((c) => c.laneId === LANE).map((c) => c.id);
    const first = await json<Board>("GET", "/api/v1/boards/brd_scriptor?perLane=20", { as: MEMBER });
    const firstIds = first.cards.filter((c) => c.laneId === LANE).map((c) => c.id);
    const page = await json<LaneCardsPage>("GET", `/api/v1/lists/${LANE}/cards?offset=20&limit=20`, { as: MEMBER });
    expect(page.total).toBe(inLane);
    expect(page.items.map((c) => c.id)).toEqual(order.slice(20, 40));
    expect([...firstIds, ...page.items.map((c) => c.id)]).toEqual(order);
  });

  it("returns an empty page past the end", async () => {
    const page = await json<LaneCardsPage>("GET", `/api/v1/lists/${LANE}/cards?offset=${inLane}&limit=20`, { as: MEMBER });
    expect(page.items).toEqual([]);
    expect(page.total).toBe(inLane);
  });

  it("rejects bad paging values", async () => {
    expect((await call("GET", "/api/v1/boards/brd_scriptor?perLane=0", { as: MEMBER })).status).toBe(400);
    expect((await call("GET", "/api/v1/boards/brd_scriptor?perLane=500", { as: MEMBER })).status).toBe(400);
    expect((await call("GET", `/api/v1/lists/${LANE}/cards?limit=500`, { as: MEMBER })).status).toBe(400);
    expect((await call("GET", `/api/v1/lists/${LANE}/cards?offset=-1`, { as: MEMBER })).status).toBe(400);
  });

  it("checks the viewer: members and Admins read pages, a person outside the project does not", async () => {
    expect((await call("GET", `/api/v1/lists/${LANE}/cards?limit=5`, { as: MEMBER })).status).toBe(200);
    expect((await call("GET", `/api/v1/lists/${LANE}/cards?limit=5`, { as: ADMIN })).status).toBe(200);
    expect((await call("GET", `/api/v1/lists/${LANE}/cards?limit=5`, { as: OUTSIDER })).status).toBe(403);
    expect((await call("GET", "/api/v1/lists/lane_nope/cards")).status).toBe(401);
    expect((await call("GET", "/api/v1/lists/lane_nope/cards", { as: MEMBER })).status).toBe(404);
  });
});
