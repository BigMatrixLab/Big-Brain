import { describe, expect, it } from "vitest";
import { matchCommands, slashQuery } from "./slash-commands";

describe("slash commands", () => {
  it("reads a command being typed", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("/Po")).toBe("po");
    expect(slashQuery(" /poll ")).toBe("poll");
  });

  it("ignores ordinary text and paths", () => {
    expect(slashQuery("hello /poll")).toBeNull();
    expect(slashQuery("/usr/bin")).toBeNull();
    expect(slashQuery("")).toBeNull();
  });

  it("lists only available commands that match", () => {
    expect(matchCommands("p", new Set(["poll", "gif"])).map((c) => c.id)).toEqual(["poll"]);
    expect(matchCommands("", new Set(["gif"])).map((c) => c.id)).toEqual(["gif"]);
    expect(matchCommands("p", new Set())).toEqual([]);
  });

  it("offers /huddle only where a huddle can start", () => {
    expect(matchCommands("hu", new Set(["huddle"] as const)).map((c) => c.id)).toEqual(["huddle"]);
    expect(matchCommands("hu", new Set(["poll"] as const))).toEqual([]);
  });
});
