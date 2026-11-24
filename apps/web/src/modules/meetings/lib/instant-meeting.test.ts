import { describe, expect, it } from "vitest";
import { INSTANT_MEETING_MAX, instantMeetingProblem } from "./instant-meeting";

describe("instant meeting", () => {
  it("needs one to eight people", () => {
    expect(instantMeetingProblem([])).toBe("Pick at least one person to call.");
    expect(instantMeetingProblem(["a"])).toBeUndefined();
    expect(instantMeetingProblem(Array.from({ length: INSTANT_MEETING_MAX }, (_, i) => `p${i}`))).toBeUndefined();
    expect(instantMeetingProblem(Array.from({ length: INSTANT_MEETING_MAX + 1 }, (_, i) => `p${i}`))).toMatch(/^Pick up to 8 people/);
  });
});
