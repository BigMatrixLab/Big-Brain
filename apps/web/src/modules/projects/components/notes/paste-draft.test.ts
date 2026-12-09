import { describe, expect, it } from "vitest";
import { draftFromClipboard, draftFromFile, FILE_ERROR, insertAt, NOTE_TITLE_MAX } from "./paste-draft";

describe("draftFromClipboard", () => {
  it("takes the title from the first heading", () => {
    const d = draftFromClipboard({ text: "intro\n\n# Plan\n\nText" });
    expect(d?.title).toBe("Plan");
    expect(d?.body).toContain("# Plan");
  });
  it("falls back to the first line", () => expect(draftFromClipboard({ text: "Just a line\nmore" })?.title).toBe("Just a line"));
  it("returns null for blank text", () => expect(draftFromClipboard({ text: "  \n " })).toBeNull());
  it("caps the title", () => expect(draftFromClipboard({ text: "x".repeat(300) })?.title.length).toBeLessThanOrEqual(NOTE_TITLE_MAX));
});

describe("draftFromFile", () => {
  it("reads a markdown file", async () => {
    const r = await draftFromFile({ name: "a.md", type: "text/markdown", size: 10 }, async () => "# Hi\nthere");
    expect(r).toMatchObject({ ok: true, draft: { title: "Hi" } });
  });
  it("rejects other types and big files", async () => {
    expect(await draftFromFile({ name: "a.png", type: "image/png", size: 10 }, async () => "x")).toEqual({ ok: false, error: FILE_ERROR });
    expect(await draftFromFile({ name: "a.md", type: "", size: 5_000_000 }, async () => "x")).toEqual({ ok: false, error: FILE_ERROR });
  });
});

describe("insertAt", () => {
  it("replaces the selection and moves the caret", () => expect(insertAt("hello world", 6, 11, "there")).toEqual({ value: "hello there", caret: 11 }));
});
