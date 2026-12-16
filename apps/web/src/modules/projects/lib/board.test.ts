import { describe, expect, it } from "vitest";
import type { CardSummary, Lane } from "@big-brain/types";
import { daysUntil, dueOnToIso, hasFilters, matchesFilters, moveCardLocal, NO_FILTERS, parseDueFilter, toFullIndex, toKanbanCard } from "./board";

const NOW = Date.parse("2026-11-18T04:30:00Z"); // Wed 18 Nov 2026, 10:30 Dhaka

const role = { id: "role_dev", name: "Software Developer", color: "#7e22ce", defaultLevel: "member" as const };
const misbah = { id: "usr_misbah", name: "Misbah Khan", role };

const lanes: Lane[] = [
  { id: "a", boardId: "b", name: "To do", wipLimit: null, done: false },
  { id: "b", boardId: "b", name: "Doing", wipLimit: 3, done: false },
  { id: "c", boardId: "b", name: "Done", wipLimit: null, done: true },
];

function card(id: string, laneId: string, extra: Partial<CardSummary> = {}): CardSummary {
  return {
    id,
    ref: `SCR-${id}`,
    projectId: "p",
    boardId: "b",
    laneId,
    title: `Card ${id}`,
    labels: [],
    priority: "low",
    assignees: [],
    startOn: null,
    dueOn: null,
    done: laneId === "c",
    checklist: { done: 0, total: 0 },
    commentCount: 0,
    attachmentCount: 0,
    watching: false,
    archivedAt: null,
    updatedAt: "2026-11-01T00:00:00Z",
    ...extra,
  };
}

const cards = [card("1", "a"), card("2", "a"), card("3", "a"), card("4", "b"), card("5", "c")];

describe("dates", () => {
  it("puts a due day at 17:00 Dhaka", () => {
    expect(dueOnToIso("2026-11-20")).toBe("2026-11-20T11:00:00.000Z");
  });
  it("counts days in Dhaka", () => {
    expect(daysUntil("2026-11-18", NOW)).toBe(0);
    expect(daysUntil("2026-11-19", NOW)).toBe(1);
    expect(daysUntil("2026-11-15", NOW)).toBe(-3);
    // 23:30 Dhaka on the 18th is still the 18th.
    expect(daysUntil("2026-11-19", Date.parse("2026-11-18T17:30:00Z"))).toBe(1);
  });
  it("maps a card for KanbanCard", () => {
    expect(toKanbanCard(card("9", "a", { dueOn: "2026-11-20" })).dueAt).toBe("2026-11-20T11:00:00.000Z");
    expect(toKanbanCard(card("9", "a")).dueAt).toBeNull();
  });
});

describe("parseDueFilter", () => {
  it("reads the due filters from the address", () => {
    expect(parseDueFilter("overdue")).toBe("overdue");
    expect(parseDueFilter("soon")).toBe("soon");
    expect(parseDueFilter("none")).toBe("none");
  });

  it("ignores anything else", () => {
    expect(parseDueFilter(null)).toBe("any");
    expect(parseDueFilter("")).toBe("any");
    expect(parseDueFilter("done")).toBe("any");
  });
});

describe("filters", () => {
  it("knows when filters are on", () => {
    expect(hasFilters(NO_FILTERS)).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, search: " x " })).toBe(true);
    expect(hasFilters({ ...NO_FILTERS, due: "overdue" })).toBe(true);
  });

  it("matches search on title and reference", () => {
    expect(matchesFilters(card("42", "a", { title: "Export to PDF" }), { ...NO_FILTERS, search: "pdf" }, NOW)).toBe(true);
    expect(matchesFilters(card("42", "a"), { ...NO_FILTERS, search: "scr-42" }, NOW)).toBe(true);
    expect(matchesFilters(card("42", "a"), { ...NO_FILTERS, search: "nope" }, NOW)).toBe(false);
  });

  it("matches assignees, including unassigned", () => {
    const mine = card("1", "a", { assignees: [misbah] });
    expect(matchesFilters(mine, { ...NO_FILTERS, assignees: ["usr_misbah"] }, NOW)).toBe(true);
    expect(matchesFilters(mine, { ...NO_FILTERS, assignees: ["unassigned"] }, NOW)).toBe(false);
    expect(matchesFilters(card("2", "a"), { ...NO_FILTERS, assignees: ["unassigned"] }, NOW)).toBe(true);
  });

  it("matches labels", () => {
    const bug = card("1", "a", { labels: [{ id: "bug", name: "Bug", color: "#dc2626" }] });
    expect(matchesFilters(bug, { ...NO_FILTERS, labels: ["bug"] }, NOW)).toBe(true);
    expect(matchesFilters(bug, { ...NO_FILTERS, labels: ["docs"] }, NOW)).toBe(false);
    expect(matchesFilters(card("2", "a"), { ...NO_FILTERS, labels: ["bug"] }, NOW)).toBe(false);
  });

  it("matches priorities", () => {
    const high = card("1", "a", { priority: "high" });
    expect(matchesFilters(high, { ...NO_FILTERS, priorities: ["high", "low"] }, NOW)).toBe(true);
    expect(matchesFilters(high, { ...NO_FILTERS, priorities: ["low"] }, NOW)).toBe(false);
    expect(matchesFilters(card("2", "a"), { ...NO_FILTERS, priorities: ["low"] }, NOW)).toBe(true);
  });

  it("matches due states and ignores finished cards for overdue", () => {
    const overdue = card("1", "a", { dueOn: "2026-11-16" });
    const soon = card("2", "a", { dueOn: "2026-11-24" });
    const later = card("3", "a", { dueOn: "2026-12-10" });
    const doneLate = card("4", "c", { dueOn: "2026-11-10" });
    const f = (due: "overdue" | "soon" | "none") => ({ ...NO_FILTERS, due });
    expect([overdue, soon, later, doneLate].filter((c) => matchesFilters(c, f("overdue"), NOW)).map((c) => c.id)).toEqual(["1"]);
    expect([overdue, soon, later, doneLate].filter((c) => matchesFilters(c, f("soon"), NOW)).map((c) => c.id)).toEqual(["2"]);
    expect(matchesFilters(card("5", "a"), f("none"), NOW)).toBe(true);
  });
});

describe("moving cards", () => {
  it("moves within a lane", () => {
    const next = moveCardLocal(cards, lanes, "1", "a", 2);
    expect(next.map((c) => c.id)).toEqual(["2", "3", "1", "4", "5"]);
  });

  it("moves to another lane and marks done in the Done lane", () => {
    const next = moveCardLocal(cards, lanes, "2", "c", 0);
    expect(next.map((c) => `${c.laneId}${c.id}`)).toEqual(["a1", "a3", "b4", "c2", "c5"]);
    expect(next.find((c) => c.id === "2")?.done).toBe(true);
  });

  it("clamps the index and ignores unknown cards", () => {
    expect(moveCardLocal(cards, lanes, "1", "b", 99).map((c) => c.id)).toEqual(["2", "3", "4", "1", "5"]);
    expect(moveCardLocal(cards, lanes, "x", "b", 0)).toEqual(cards);
  });

  it("maps a filtered position to the full lane", () => {
    const full = [card("1", "a"), card("2", "a"), card("3", "a"), card("4", "a")];
    const visible = [full[0]!, full[2]!]; // 2 and 4 are hidden
    expect(toFullIndex(full, visible, 0, "x")).toBe(0);
    expect(toFullIndex(full, visible, 1, "x")).toBe(2);
    expect(toFullIndex(full, visible, 2, "x")).toBe(3);
    // Moving card 1 down one place among visible cards puts it after card 3.
    expect(toFullIndex(full, visible, 1, "1")).toBe(2);
    expect(toFullIndex(full, [], 0, "x")).toBe(4);
  });
});
