import { describe, expect, it } from "vitest";
import { parseRecent, pushRecent, rankCommands } from "./command-search";

const items = [
  { label: "Home" },
  { label: "Projects", keywords: "boards kanban cards" },
  { label: "New project" },
  { label: "Log Book", keywords: "weekly log" },
  { label: "Submit Log Book", keywords: "weekly log" },
  { label: "Misbah Khan", keywords: "software developer" },
];

describe("rankCommands", () => {
  it("returns everything for an empty query", () => {
    expect(rankCommands(items, "  ")).toHaveLength(items.length);
  });

  it("puts labels that start with the query first", () => {
    expect(rankCommands(items, "pro").map((i) => i.label)).toEqual(["Projects", "New project"]);
  });

  it("matches keywords and needs every word", () => {
    expect(rankCommands(items, "kanban").map((i) => i.label)).toEqual(["Projects"]);
    expect(rankCommands(items, "log sub").map((i) => i.label)).toEqual(["Submit Log Book"]);
    expect(rankCommands(items, "book").map((i) => i.label)).toEqual(["Log Book", "Submit Log Book"]);
  });

  it("ignores case and finds nothing for unknown words", () => {
    expect(rankCommands(items, "MISBAH").map((i) => i.label)).toEqual(["Misbah Khan"]);
    expect(rankCommands(items, "zzz")).toEqual([]);
  });
});

describe("recent commands", () => {
  it("moves an item to the front without duplicates and caps the list", () => {
    expect(pushRecent(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
    expect(pushRecent(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
  });

  it("parses stored lists defensively", () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent("not json")).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    expect(parseRecent('["page:/", 3, "action:theme"]')).toEqual(["page:/", "action:theme"]);
  });
});
