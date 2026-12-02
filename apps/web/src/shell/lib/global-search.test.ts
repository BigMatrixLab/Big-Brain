import { describe, expect, it } from "vitest";
import type { SearchResult } from "@big-brain/types";
import { groupResults, serverQuery } from "./global-search";

const hit = (kind: SearchResult["kind"], id: string): SearchResult => ({ kind, id, title: `${kind} ${id}`, href: `/x/${id}` });

describe("groupResults", () => {
  it("lists groups in the fixed order whatever order the results come in", () => {
    const groups = groupResults([hit("fund", "f1"), hit("card", "c1"), hit("person", "p1"), hit("channel", "h1"), hit("project", "j1")]);
    expect(groups.map((g) => g.kind)).toEqual(["person", "project", "card", "channel", "fund"]);
    expect(groups.map((g) => g.title)).toEqual(["People", "Projects", "Cards", "Channels", "Funds"]);
  });

  it("drops people already shown from the local results, and empties the group", () => {
    const groups = groupResults([hit("person", "usr_a"), hit("person", "usr_b"), hit("card", "c1")], new Set(["usr_a"]));
    expect(groups[0]?.results.map((r) => r.id)).toEqual(["usr_b"]);
    expect(groupResults([hit("person", "usr_a")], new Set(["usr_a"]))).toEqual([]);
  });

  it("only skips people, never other kinds with the same id", () => {
    const groups = groupResults([hit("project", "usr_a")], new Set(["usr_a"]));
    expect(groups).toHaveLength(1);
  });

  it("drops a repeated result", () => {
    expect(groupResults([hit("card", "c1"), hit("card", "c1")])[0]?.results).toHaveLength(1);
  });

  it("returns nothing for no results", () => {
    expect(groupResults([])).toEqual([]);
  });
});

describe("serverQuery", () => {
  it("needs 2 to 80 characters after trimming", () => {
    expect(serverQuery("a")).toBeNull();
    expect(serverQuery("  a ")).toBeNull();
    expect(serverQuery("  SCR-46 ")).toBe("SCR-46");
    expect(serverQuery("x".repeat(80))).toHaveLength(80);
    expect(serverQuery("x".repeat(81))).toBeNull();
  });
});
