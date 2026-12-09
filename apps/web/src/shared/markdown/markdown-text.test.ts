import { describe, expect, it } from "vitest";
import { isMarkdownFile, NOTE_FILE_MAX_BYTES } from "./html-to-markdown";
import { outline, previewOf, titleFromMarkdown } from "./markdown-outline";
import { toggleTask } from "./markdown-toggle";

describe("toggleTask", () => {
  const src = ["- [ ] one", "```", "- [ ] in code", "```", "* [x] two", "1. [ ] three", "+ [ ] four"].join("\n");
  it("flips the Nth task and skips fenced code", () => {
    expect(toggleTask(src, 0, true).split("\n")[0]).toBe("- [x] one");
    expect(toggleTask(src, 1, false).split("\n")[4]).toBe("* [ ] two");
    expect(toggleTask(src, 2, true).split("\n")[5]).toBe("1. [x] three");
    expect(toggleTask(src, 3, true).split("\n")[6]).toBe("+ [x] four");
    expect(toggleTask(src, 0, true)).toContain("- [ ] in code");
  });
  it("returns the source for an unknown index and keeps CRLF", () => {
    expect(toggleTask(src, 9, true)).toBe(src);
    expect(toggleTask("- [ ] a\r\n- [ ] b\r\n", 1, true)).toBe("- [ ] a\r\n- [x] b\r\n");
  });
  it("handles nested tasks", () => {
    expect(toggleTask("- [ ] a\n  - [ ] b", 1, true)).toBe("- [ ] a\n  - [x] b");
  });
});

describe("outline", () => {
  it("lists h1 to h4, ignores code and makes unique ids", () => {
    const src = "# Plan\n## Scope\n```\n# not a heading\n```\n## Scope\n##### too deep\n### **Bold** `code`";
    expect(outline(src)).toEqual([
      { level: 1, text: "Plan", id: "plan" },
      { level: 2, text: "Scope", id: "scope" },
      { level: 2, text: "Scope", id: "scope-2" },
      { level: 3, text: "Bold code", id: "bold-code" },
    ]);
  });
});

describe("titleFromMarkdown", () => {
  it("prefers the first h1", () => expect(titleFromMarkdown("intro\n\n# **Big** plan\n")).toBe("Big plan"));
  it("falls back to the first line, marks stripped", () => {
    expect(titleFromMarkdown("\n\n> - [ ] **Call** [Sam](https://x.y)")).toBe("Call Sam");
    expect(titleFromMarkdown("## Sub heading")).toBe("Sub heading");
  });
  it("handles empty and long input", () => {
    expect(titleFromMarkdown("  \n\n")).toBe("Untitled note");
    expect(titleFromMarkdown("a".repeat(300)).length).toBe(120);
  });
});

describe("previewOf", () => {
  it("strips marks and cuts at max", () => {
    expect(previewOf("# Hi\n\nSome **bold** text\n- item")).toBe("Hi Some bold text item");
    expect(previewOf("x".repeat(50), 10)).toBe("xxxxxxxxx…");
  });
});

describe("isMarkdownFile", () => {
  it("accepts notes by extension or type within 1 MB", () => {
    expect(isMarkdownFile({ name: "a.MD", type: "", size: 10 })).toBe(true);
    expect(isMarkdownFile({ name: "a.markdown", type: "", size: 10 })).toBe(true);
    expect(isMarkdownFile({ name: "a", type: "text/markdown", size: 10 })).toBe(true);
    expect(isMarkdownFile({ name: "a.txt", type: "text/plain", size: NOTE_FILE_MAX_BYTES })).toBe(true);
    expect(isMarkdownFile({ name: "a.md", type: "", size: NOTE_FILE_MAX_BYTES + 1 })).toBe(false);
    expect(isMarkdownFile({ name: "a.pdf", type: "application/pdf", size: 10 })).toBe(false);
  });
});
