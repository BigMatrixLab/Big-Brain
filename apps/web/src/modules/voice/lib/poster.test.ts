import { describe, expect, it } from "vitest";
import { POSTER_AHEAD_MS, channelMeetingState, formatCountdown, posterPhase, spokenCountdown } from "./poster";

const START = "2026-12-10T14:00:00.000Z";
const at = (msBefore: number) => Date.parse(START) - msBefore;

describe("meeting poster", () => {
  it("opens 12 minutes before the start", () => {
    expect(posterPhase(START, at(POSTER_AHEAD_MS + 1000))).toEqual({ phase: "hidden" });
    expect(posterPhase(START, at(POSTER_AHEAD_MS))).toEqual({ phase: "countdown", msLeft: POSTER_AHEAD_MS });
  });

  it("goes away when the meeting starts", () => {
    expect(posterPhase(START, at(1))).toEqual({ phase: "countdown", msLeft: 1 });
    expect(posterPhase(START, at(0))).toEqual({ phase: "hidden" });
    expect(posterPhase(START, at(-60_000))).toEqual({ phase: "hidden" });
  });

  it("ignores a time it cannot read", () => {
    expect(posterPhase("not a date", Date.now())).toEqual({ phase: "hidden" });
  });

  it("formats the countdown as minutes and seconds", () => {
    expect(formatCountdown(12 * 60_000)).toBe("12:00");
    expect(formatCountdown(61_000)).toBe("1:01");
    expect(formatCountdown(500)).toBe("0:01");
    expect(formatCountdown(0)).toBe("0:00");
  });

  it("speaks whole minutes", () => {
    expect(spokenCountdown(5 * 60_000 - 10)).toBe("Starts in about 5 minutes");
    expect(spokenCountdown(20_000)).toBe("Starts in about 1 minute");
  });
});

describe("channelMeetingState", () => {
  const start = Date.parse("2026-11-20T14:00:00.000Z");
  it("shows the time until the first alert, then counts down, then says now", () => {
    expect(channelMeetingState(start, start - 11 * 60_000)).toEqual({ kind: "time" });
    expect(channelMeetingState(start, start - 10 * 60_000)).toEqual({ kind: "countdown", msLeft: 600_000 });
    expect(channelMeetingState(start, start - 1000)).toEqual({ kind: "countdown", msLeft: 1000 });
    expect(channelMeetingState(start, start)).toEqual({ kind: "now" });
  });
});
