import { describe, expect, it } from "vitest";
import { placeCard } from "./place-card";

const view = { width: 1000, height: 700 };
const card = { width: 280, height: 160 };

describe("placeCard", () => {
  it("sits under the anchor, aligned to its left edge", () => {
    expect(placeCard({ left: 100, top: 100, width: 80, height: 20 }, card, view)).toEqual({ left: 100, top: 126, above: false });
  });

  it("stays inside the right edge of the viewport", () => {
    expect(placeCard({ left: 900, top: 100, width: 80, height: 20 }, card, view).left).toBe(712);
  });

  it("stays inside the left edge", () => {
    expect(placeCard({ left: -20, top: 100, width: 80, height: 20 }, card, view).left).toBe(8);
  });

  it("flips above when there is no room below", () => {
    expect(placeCard({ left: 100, top: 600, width: 80, height: 20 }, card, view)).toEqual({ left: 100, top: 434, above: true });
  });

  it("stays below when there is no room above either", () => {
    expect(placeCard({ left: 100, top: 60, width: 80, height: 20 }, card, { width: 1000, height: 200 }).above).toBe(false);
  });
});
