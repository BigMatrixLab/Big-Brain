import { describe, expect, it } from "vitest";
import { checkVote, newPoll, viewPoll } from "./poll";

const NOW = Date.parse("2026-12-10T06:00:00Z");
const input = { question: " Lunch? ", options: ["Biryani", "Khichuri", "Salad"], multiple: false, durationMinutes: 60 };

describe("polls", () => {
  it("sets the close time from the duration, or leaves it open", () => {
    expect(newPoll(input, NOW).closesAt).toBe("2026-12-10T07:00:00.000Z");
    expect(newPoll({ ...input, durationMinutes: null }, NOW).closesAt).toBeNull();
    expect(newPoll(input, NOW).question).toBe("Lunch?");
  });

  it("counts voters once and marks the viewer's own picks", () => {
    const poll = newPoll({ ...input, multiple: true }, NOW);
    const view = viewPoll(poll, { a: [0, 1], b: [1], c: [] }, "a", NOW);
    expect(view.options.map((o) => o.votes)).toEqual([1, 2, 0]);
    expect(view.options.map((o) => o.mine)).toEqual([true, true, false]);
    expect(view.totalVoters).toBe(2);
  });

  it("closes by time and by the author", () => {
    const poll = newPoll(input, NOW);
    expect(viewPoll(poll, {}, "a", NOW).closed).toBe(false);
    expect(viewPoll(poll, {}, "a", NOW + 61 * 60_000).closed).toBe(true);
    expect(viewPoll({ ...poll, closedAt: "2026-12-10T06:10:00.000Z" }, {}, "a", NOW).closed).toBe(true);
  });

  it("refuses votes on a closed poll, many picks on a single poll and unknown options", () => {
    const poll = newPoll(input, NOW);
    expect(checkVote(poll, [0], NOW)).toEqual({ ok: true, picks: [0] });
    expect(checkVote(poll, [0], NOW + 2 * 3_600_000).ok).toBe(false);
    expect(checkVote(poll, [0, 1], NOW).ok).toBe(false);
    expect(checkVote(poll, [3], NOW).ok).toBe(false);
    expect(checkVote(poll, [], NOW)).toEqual({ ok: true, picks: [] });
  });
});
