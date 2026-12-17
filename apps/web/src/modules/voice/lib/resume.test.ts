import { describe, expect, it } from "vitest";
import { RESUME_KEY, RESUME_WINDOW_MS, saveResume, takeResume } from "./resume";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

describe("takeResume", () => {
  it("returns a room the page left a moment ago, once", () => {
    const s = memory();
    saveResume({ roomId: "lng_a", muted: true, leftAt: 1_000 }, s);
    expect(takeResume(5_000, s)).toEqual({ roomId: "lng_a", muted: true, leftAt: 1_000 });
    expect(takeResume(5_000, s)).toBeNull();
  });

  it("ignores a call the page never left (still open or closed with the tab)", () => {
    const s = memory();
    saveResume({ roomId: "lng_a", muted: false, leftAt: null }, s);
    expect(takeResume(5_000, s)).toBeNull();
    expect(s.data.has(RESUME_KEY)).toBe(false);
  });

  it("ignores an old record and bad data", () => {
    const s = memory();
    saveResume({ roomId: "lng_a", muted: false, leftAt: 1_000 }, s);
    expect(takeResume(1_000 + RESUME_WINDOW_MS + 1, s)).toBeNull();
    s.setItem(RESUME_KEY, "{oops");
    expect(takeResume(2_000, s)).toBeNull();
  });
});
