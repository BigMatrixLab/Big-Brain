import { describe, expect, it } from "vitest";
import { createSequenceTracker, isCommandMenuKey, isPlainKey, SEQUENCE_MS } from "./shortcuts";

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe("command menu key", () => {
  it("is Ctrl+K or Cmd+K only", () => {
    expect(isCommandMenuKey(key("k", { ctrlKey: true }))).toBe(true);
    expect(isCommandMenuKey(key("K", { metaKey: true }))).toBe(true);
    expect(isCommandMenuKey(key("k"))).toBe(false);
    expect(isCommandMenuKey(key("k", { ctrlKey: true, shiftKey: true }))).toBe(false);
  });

  it("treats Shift as plain but not Ctrl, Cmd or Alt", () => {
    expect(isPlainKey(key("?", { shiftKey: true }))).toBe(true);
    expect(isPlainKey(key("g", { altKey: true }))).toBe(false);
  });
});

describe("g sequences", () => {
  it("opens a page after g and a known key", () => {
    let t = 0;
    const track = createSequenceTracker(() => t);
    expect(track("g")).toBeNull();
    t = 300;
    expect(track("p")).toBe("Projects");
    expect(track("h")).toBeNull();
  });

  it("forgets g after the timeout and ignores unknown keys", () => {
    let t = 0;
    const track = createSequenceTracker(() => t);
    track("g");
    t = SEQUENCE_MS + 1;
    expect(track("h")).toBeNull();
    track("g");
    expect(track("x")).toBeNull();
    expect(track("l")).toBeNull();
  });
});
