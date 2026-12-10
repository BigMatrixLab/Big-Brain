import { describe, expect, it } from "vitest";
import { posterBrief, POSTER_BLANK_FROM } from "./poster-brief";
import { posterBoxHeight, posterDocument, posterScale } from "./poster-frame";

describe("poster frame", () => {
  it("puts the policy first in the head", () => {
    const out = posterDocument("<!doctype html><html><head><title>x</title></head><body>hi</body></html>");
    expect(out.indexOf("Content-Security-Policy")).toBeLessThan(out.indexOf("<title>"));
    expect(out.startsWith("<!doctype html>")).toBe(true);
    expect(out).toContain("default-src 'none'");
  });

  it("adds a head when there is none, and wraps bare markup", () => {
    expect(posterDocument("<html><body>a</body></html>")).toMatch(/<html><head><meta[^>]+><\/head><body>/);
    expect(posterDocument("<h1>Hi</h1>")).toMatch(/<body><h1>Hi<\/h1><\/body>/);
  });

  it("scales the 1600 px canvas to the box", () => {
    expect(posterScale(800)).toBe(0.5);
    expect(posterScale(0)).toBe(0);
    expect(posterBoxHeight(800)).toBe(450);
  });
});

describe("poster brief", () => {
  it("names the size, the blank band, the title and the time", () => {
    const text = posterBrief({ title: "Town hall", when: "Thu 20 Nov 2026, 8:00 PM" });
    expect(text).toContain("1600 px wide and 900 px tall");
    expect(text).toContain(`y = ${POSTER_BLANK_FROM}`);
    expect(text).toContain("Town hall");
    expect(text).toContain("8:00 PM");
    expect(text).not.toContain("—");
  });
});
