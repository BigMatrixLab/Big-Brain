import { describe, expect, it } from "vitest";
import { isFinishedLane } from "./lanes";

describe("isFinishedLane", () => {
  it("counts Done and Review lanes as finished", () => {
    expect(isFinishedLane({ name: "Done", done: true })).toBe(true);
    expect(isFinishedLane({ name: "Review", done: false })).toBe(true);
    expect(isFinishedLane({ name: "Code review", done: false })).toBe(true);
  });
  it("leaves other lanes open", () => {
    expect(isFinishedLane({ name: "To do", done: false })).toBe(false);
    expect(isFinishedLane({ name: "In progress", done: false })).toBe(false);
  });
});
