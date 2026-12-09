import { describe, expect, it } from "vitest";
import { diffStats, lineDiff } from "./note-diff";

describe("lineDiff", () => {
  it("marks nothing when the texts match", () => {
    const d = lineDiff("a\nb", "a\nb");
    expect(d.every((l) => l.kind === "same")).toBe(true);
    expect(diffStats(d)).toEqual({ added: 0, removed: 0 });
  });

  it("marks an added line", () => {
    expect(lineDiff("a\nc", "a\nb\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "added", text: "b" },
      { kind: "same", text: "c" },
    ]);
  });

  it("marks a removed line", () => {
    expect(lineDiff("a\nb\nc", "a\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "same", text: "c" },
    ]);
  });

  it("marks a changed line as removed then added", () => {
    const d = lineDiff("one\ntwo\nthree", "one\n2\nthree");
    expect(d.map((l) => l.kind)).toEqual(["same", "removed", "added", "same"]);
  });

  it("handles an empty before (first version) and an empty after", () => {
    expect(diffStats(lineDiff("", "x\ny"))).toEqual({ added: 2, removed: 0 });
    expect(diffStats(lineDiff("x\ny", ""))).toEqual({ added: 0, removed: 2 });
  });

  it("finds changes in the middle of a longer text", () => {
    const d = lineDiff("a\nb\nc\nd\ne", "a\nb\nX\nd\ne");
    expect(diffStats(d)).toEqual({ added: 1, removed: 1 });
  });
});
