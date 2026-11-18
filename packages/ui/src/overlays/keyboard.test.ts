import { describe, expect, it } from "vitest";
import { isPrintableKey, nextRovingIndex, typeaheadMatch } from "./keyboard";

const none = [false, false, false, false];

describe("nextRovingIndex", () => {
  it("moves and wraps along the orientation", () => {
    expect(nextRovingIndex("ArrowDown", 0, none, "vertical")).toBe(1);
    expect(nextRovingIndex("ArrowDown", 3, none, "vertical")).toBe(0);
    expect(nextRovingIndex("ArrowUp", 0, none, "vertical")).toBe(3);
    expect(nextRovingIndex("ArrowRight", 1, none, "horizontal")).toBe(2);
    expect(nextRovingIndex("ArrowLeft", 0, none, "horizontal")).toBe(3);
  });

  it("ignores keys for the other orientation", () => {
    expect(nextRovingIndex("ArrowRight", 0, none, "vertical")).toBeNull();
    expect(nextRovingIndex("ArrowDown", 0, none, "horizontal")).toBeNull();
    expect(nextRovingIndex("a", 0, none, "vertical")).toBeNull();
  });

  it("skips disabled entries, including for Home and End", () => {
    const disabled = [true, false, true, false];
    expect(nextRovingIndex("ArrowDown", 1, disabled, "vertical")).toBe(3);
    expect(nextRovingIndex("ArrowDown", 3, disabled, "vertical")).toBe(1);
    expect(nextRovingIndex("Home", 3, disabled, "vertical")).toBe(1);
    expect(nextRovingIndex("End", 0, [false, false, true], "vertical")).toBe(1);
  });

  it("starts from nothing selected", () => {
    expect(nextRovingIndex("ArrowDown", -1, none, "vertical")).toBe(0);
  });

  it("returns null when everything is disabled or the list is empty", () => {
    expect(nextRovingIndex("ArrowDown", 0, [true, true], "vertical")).toBeNull();
    expect(nextRovingIndex("Home", 0, [], "vertical")).toBeNull();
  });
});

describe("typeaheadMatch", () => {
  const labels = ["Edit card", "Assign", "Set due date", "Archive card", "Duplicate"];
  const enabled = labels.map(() => false);

  it("finds the next item starting with the letter", () => {
    expect(typeaheadMatch(labels, enabled, 0, "s")).toBe(2);
    expect(typeaheadMatch(labels, enabled, 0, "D")).toBe(4);
  });

  it("cycles through items when the same letter repeats", () => {
    expect(typeaheadMatch(labels, enabled, 1, "a")).toBe(3);
    expect(typeaheadMatch(labels, enabled, 3, "aa")).toBe(1);
  });

  it("keeps the current item while a longer word still matches", () => {
    expect(typeaheadMatch(labels, enabled, 3, "ar")).toBe(3);
    expect(typeaheadMatch(labels, enabled, 1, "ar")).toBe(3);
  });

  it("skips disabled items and returns null without a match", () => {
    expect(typeaheadMatch(labels, [false, true, false, false, false], 0, "a")).toBe(3);
    expect(typeaheadMatch(labels, enabled, 0, "z")).toBeNull();
    expect(typeaheadMatch(labels, enabled, 0, "")).toBeNull();
  });
});

describe("isPrintableKey", () => {
  const key = (k: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; metaKey: boolean }> = {}) => ({
    key: k,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...mods,
  });

  it("accepts letters and rejects keys with modifiers, Space and named keys", () => {
    expect(isPrintableKey(key("a"))).toBe(true);
    expect(isPrintableKey(key("a", { ctrlKey: true }))).toBe(false);
    expect(isPrintableKey(key(" "))).toBe(false);
    expect(isPrintableKey(key("Enter"))).toBe(false);
  });
});
