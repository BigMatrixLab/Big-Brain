import { describe, expect, it } from "vitest";
import { BUBBLE_SIZE, clampPoint, DEFAULT_FLOAT, nudge, parseFloatState, snapToEdge } from "./float-position";

const view = { w: 1000, h: 700 };
const card = { w: 272, h: 130 };

describe("clampPoint", () => {
  it("keeps the box inside the window", () => {
    expect(clampPoint({ x: -50, y: -10 }, card, view)).toEqual({ x: 8, y: 8 });
    expect(clampPoint({ x: 900, y: 690 }, card, view)).toEqual({ x: 1000 - 272 - 8, y: 700 - 130 - 8 });
  });

  it("leaves a point that already fits", () => {
    expect(clampPoint({ x: 300, y: 200 }, card, view)).toEqual({ x: 300, y: 200 });
  });

  it("puts a box bigger than the window at the margin", () => {
    expect(clampPoint({ x: 50, y: 50 }, { w: 2000, h: 2000 }, view)).toEqual({ x: 8, y: 8 });
  });
});

describe("snapToEdge", () => {
  const bubble = { w: BUBBLE_SIZE, h: BUBBLE_SIZE };
  it("slides to the left edge from the left half", () => {
    expect(snapToEdge({ x: 300, y: 120 }, bubble, view)).toEqual({ x: 8, y: 120 });
  });

  it("slides to the right edge from the right half", () => {
    expect(snapToEdge({ x: 700, y: 120 }, bubble, view)).toEqual({ x: 1000 - BUBBLE_SIZE - 8, y: 120 });
  });

  it("also keeps it inside vertically", () => {
    expect(snapToEdge({ x: 700, y: 5000 }, bubble, view)).toEqual({ x: 1000 - BUBBLE_SIZE - 8, y: 700 - BUBBLE_SIZE - 8 });
  });
});

describe("nudge", () => {
  it("moves by 16 and by 64 with Shift", () => {
    expect(nudge({ x: 100, y: 100 }, "ArrowRight", false)).toEqual({ x: 116, y: 100 });
    expect(nudge({ x: 100, y: 100 }, "ArrowUp", true)).toEqual({ x: 100, y: 36 });
  });

  it("ignores other keys", () => {
    expect(nudge({ x: 1, y: 1 }, "a", false)).toBeNull();
  });
});

describe("parseFloatState", () => {
  it("reads a saved state", () => {
    expect(parseFloatState('{"mode":"bubble","pos":{"x":10,"y":20}}')).toEqual({ mode: "bubble", pos: { x: 10, y: 20 } });
  });

  it("falls back on junk", () => {
    expect(parseFloatState("not json")).toEqual(DEFAULT_FLOAT);
    expect(parseFloatState(null)).toEqual(DEFAULT_FLOAT);
    expect(parseFloatState('{"mode":"x","pos":{"x":"a"}}')).toEqual(DEFAULT_FLOAT);
  });
});
