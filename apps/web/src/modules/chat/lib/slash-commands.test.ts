import { describe, expect, it } from "vitest";
import { matchCommands, improveBody, slashQuery } from "./slash-commands";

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

describe("improveBody", () => {
  it("takes the message after /improve", () => {
    expect(improveBody("/improve i has a pen")).toBe("i has a pen");
    expect(improveBody("/Improve  line one\nline two  ")).toBe("line one\nline two");
  });
  it("is null for other text, an empty message, or a different command", () => {
    expect(improveBody("hello")).toBeNull();
    expect(improveBody("/improve")).toBeNull();
    expect(improveBody("/improve   ")).toBeNull();
    expect(improveBody("/improvement now")).toBeNull();
    expect(improveBody("say /improve this")).toBeNull();
  });
});
