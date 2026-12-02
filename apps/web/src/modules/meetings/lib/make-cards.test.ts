import { describe, expect, it } from "vitest";
import type { MeetingActionItem } from "@big-brain/types";
import { unconverted, withCards } from "./make-cards";

const person = { id: "usr_a", name: "A" } as MeetingActionItem["createdBy"];
const item = (id: string, card: MeetingActionItem["card"] = null): MeetingActionItem => ({
  id,
  text: id,
  assignee: null,
  dueDate: null,
  done: false,
  doneAt: null,
  createdBy: person,
  createdAt: "2026-11-18T00:00:00Z",
  card,
});

describe("make cards helpers", () => {
  it("puts each new card on its own item and leaves the others alone", () => {
    const items = [item("a"), item("b"), item("c", { id: "crd_c", reference: "SCR-3", projectId: "prj_scriptor" })];
    const next = withCards(items, [{ itemId: "b", cardId: "crd_b", reference: "SCR-9", projectId: "prj_scriptor" }]);
    expect(next.map((i) => i.card?.reference ?? null)).toEqual([null, "SCR-9", "SCR-3"]);
    expect(next[0]).toBe(items[0]);
  });

  it("counts only items without a card", () => {
    const items = [item("a"), item("b", { id: "x", reference: "SCR-1", projectId: "p" }), item("c")];
    expect(unconverted(items).map((i) => i.id)).toEqual(["a", "c"]);
  });
});
