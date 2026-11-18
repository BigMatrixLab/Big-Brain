import { describe, expect, it } from "vitest";
import { diffLines, summariseChanges } from "./diff-lines";

describe("diffLines", () => {
  it("marks added and removed lines and keeps the rest", () => {
    const changes = diffLines(["Built the picker", "Wrote tests"], ["Built the citation picker", "Wrote tests", "Fixed paste"]);
    expect(changes).toEqual([
      { kind: "removed", text: "Built the picker" },
      { kind: "added", text: "Built the citation picker" },
      { kind: "same", text: "Wrote tests" },
      { kind: "added", text: "Fixed paste" },
    ]);
    expect(summariseChanges(changes)).toBe("2 added, 1 removed");
  });

  it("treats the first version as all added", () => {
    expect(diffLines([], ["One", "Two"]).map((c) => c.kind)).toEqual(["added", "added"]);
  });

  it("says when nothing changed", () => {
    const changes = diffLines(["Same"], ["Same"]);
    expect(changes).toEqual([{ kind: "same", text: "Same" }]);
    expect(summariseChanges(changes)).toBe("No changes");
  });

  it("handles removals at the end", () => {
    expect(diffLines(["A", "B", "C"], ["A"]).map((c) => `${c.kind}:${c.text}`)).toEqual(["same:A", "removed:B", "removed:C"]);
  });
});
