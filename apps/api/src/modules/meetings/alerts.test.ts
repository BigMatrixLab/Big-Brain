import { describe, expect, it } from "vitest";
import { POSTER_AHEAD_MS, alertKey, alertTitle, dueStage, joinLink } from "./alerts";

const MIN = 60_000;
const START = Date.parse("2026-12-10T14:00:00Z");

describe("meeting join alerts", () => {
  it("sends nothing until 10 minutes before", () => {
    expect(dueStage(START, START - 11 * MIN)).toBeNull();
    expect(dueStage(START, START - 10 * MIN - 1)).toBeNull();
  });

  it("sends the 10 minute alert from 10 to 5 minutes before", () => {
    expect(dueStage(START, START - 10 * MIN)).toBe("t10");
    expect(dueStage(START, START - 6 * MIN)).toBe("t10");
  });

  it("sends the 5 minute alert in the last 5 minutes, and nothing once it has started", () => {
    expect(dueStage(START, START - 5 * MIN)).toBe("t5");
    expect(dueStage(START, START - 1)).toBe("t5");
    expect(dueStage(START, START)).toBeNull();
    expect(dueStage(START, START + MIN)).toBeNull();
  });

  it("opens the poster before the first alert", () => {
    expect(POSTER_AHEAD_MS).toBe(12 * MIN);
  });

  it("names the stage in the key and the title, and joins straight in", () => {
    expect(alertKey("t10", "mtg_1")).toBe("t10:mtg_1");
    expect(alertTitle("t5", "All hands")).toBe("All hands starts in 5 minutes");
    expect(joinLink("lng_x")).toBe("/chat/?v=lng_x&join=1");
  });
});
