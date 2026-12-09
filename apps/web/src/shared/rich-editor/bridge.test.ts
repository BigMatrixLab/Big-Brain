// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { createExtensions } from "./extensions";
import { clipboardToMarkdown, isSafeImage, isSafeLink, looksLikeMarkdown, normalizeLinkUrl, normalizeOutput, toMarkdown } from "./markdown-bridge";

describe("link allow-list", () => {
  it("allows http, https and mailto only", () => {
    for (const url of ["http://a.com", "https://a.com/x?y=1", "HTTPS://A.COM", "mailto:a@b.co"]) expect(isSafeLink(url)).toBe(true);
    for (const url of ["javascript:alert(1)", "data:text/html,x", "ftp://a.com", "vbscript:x", "//a.com", "tel:123", " javascript:x"]) expect(isSafeLink(url)).toBe(false);
  });
  it("allows images by https only", () => {
    expect(isSafeImage("https://a.com/x.png")).toBe(true);
    for (const url of ["http://a.com/x.png", "data:image/png;base64,AAAA", "javascript:x", "/x.png"]) expect(isSafeImage(url)).toBe(false);
  });
  it("turns what a person types into a safe address, or refuses", () => {
    expect(normalizeLinkUrl("example.com")).toBe("https://example.com");
    expect(normalizeLinkUrl("  https://example.com/a  ")).toBe("https://example.com/a");
    expect(normalizeLinkUrl("name@example.com")).toBe("mailto:name@example.com");
    expect(normalizeLinkUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeLinkUrl("data:text/html,x")).toBeNull();
    expect(normalizeLinkUrl("two words")).toBeNull();
    expect(normalizeLinkUrl("   ")).toBeNull();
  });
  it("never keeps an unsafe link in the editor", () => {
    const editor = new Editor({
      extensions: createExtensions({ mode: "note" }),
      content: "[bad](javascript:alert(1)) and [good](https://example.com)",
      contentType: "markdown",
    });
    const md = toMarkdown(editor);
    editor.destroy();
    expect(md).not.toContain("javascript:");
    expect(md).toContain("[good](https://example.com)");
  });
  it("keeps an http image link as an image only for https", () => {
    const editor = new Editor({ extensions: createExtensions({ mode: "note" }), content: "![a](https://example.com/a.png)", contentType: "markdown" });
    expect(editor.getHTML()).toContain('src="https://example.com/a.png"');
    editor.commands.setContent("![b](http://example.com/b.png)", { contentType: "markdown" });
    expect(editor.getHTML()).not.toContain("<img");
    editor.destroy();
  });
});

describe("empty document", () => {
  it("is an empty string", () => {
    const editor = new Editor({ extensions: createExtensions({ mode: "note" }), content: "", contentType: "markdown" });
    expect(toMarkdown(editor)).toBe("");
    editor.commands.setContent("text", { contentType: "markdown" });
    editor.commands.clearContent();
    expect(toMarkdown(editor)).toBe("");
    editor.destroy();
    expect(normalizeOutput("\n \n")).toBe("");
  });
});

describe("paste detection", () => {
  it("reads Markdown text as Markdown", () => {
    for (const text of ["# Title\n\nbody", "- a\n- b", "1. a\n2. b", "| a | b |\n| --- | --- |\n| 1 | 2 |", "```\ncode\n```", "some **bold** text", "see [x](https://a.com)", "- [ ] todo", "> quote", "use `code` here"]) {
      expect(looksLikeMarkdown(text), text).toBe(true);
      expect(clipboardToMarkdown({ text }).kind).toBe("markdown");
    }
  });
  it("keeps plain prose as plain text", () => {
    for (const text of ["Just a sentence.", "Price is 5 > 3 and 2 < 4.", "snake_case_name and 3 * 4", "আজকের সভা নিয়ে কথা", "a - b", "Line one\nLine two"]) {
      expect(looksLikeMarkdown(text), text).toBe(false);
      expect(clipboardToMarkdown({ text }).kind).toBe("plain");
    }
  });
  it("cleans HTML from the web with the shared converter", () => {
    const out = clipboardToMarkdown({ text: "Title Item", html: "<h2>Title</h2><ul><li>Item</li></ul><p>A <strong>bold</strong> <a href=\"https://a.com\">link</a></p>" });
    expect(out.kind).toBe("html");
    expect(out.markdown).toContain("## Title");
    expect(out.markdown).toContain("- Item");
    expect(out.markdown).toContain("**bold**");
    expect(out.markdown).toContain("[link](https://a.com)");
  });
  it("treats HTML with no real formatting as plain text", () => {
    expect(clipboardToMarkdown({ text: "hello world", html: "<span style=\"color:red\">hello world</span>" }).kind).toBe("plain");
  });
});
