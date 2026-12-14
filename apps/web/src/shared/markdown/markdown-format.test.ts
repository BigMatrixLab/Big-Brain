import { describe, expect, it } from "vitest";
import { applyMarkdown } from "./markdown-format";

describe("markdown format", () => {
  it("bolds a selection and takes it off again", () => {
    const on = applyMarkdown("bold", "make it loud", 8, 12);
    expect(on.value).toBe("make it **loud**");
    expect(applyMarkdown("bold", on.value, on.selectionStart, on.selectionEnd).value).toBe("make it loud");
  });
  it("does not mistake bold for italic", () => {
    const bold = "**loud**";
    expect(applyMarkdown("italic", bold, 2, 6).value).toBe("***loud***");
  });
  it("leaves the caret between an empty pair", () => {
    const r = applyMarkdown("code", "a ", 2, 2);
    expect(r.value).toBe("a ``");
    expect(r.selectionStart).toBe(3);
  });
  it("toggles a heading on every touched line", () => {
    const on = applyMarkdown("heading", "one\ntwo", 0, 7);
    expect(on.value).toBe("## one\n## two");
    expect(applyMarkdown("heading", on.value, on.selectionStart, on.selectionEnd).value).toBe("one\ntwo");
  });
  it("makes lists and quotes", () => {
    expect(applyMarkdown("bullets", "a\nb", 0, 3).value).toBe("- a\n- b");
    expect(applyMarkdown("numbers", "a", 0, 1).value).toBe("1. a");
    expect(applyMarkdown("quote", "a", 0, 1).value).toBe("> a");
  });
  it("makes a link with the address selected", () => {
    const r = applyMarkdown("link", "see docs", 4, 8);
    expect(r.value).toBe("see [docs](url)");
    expect(r.value.slice(r.selectionStart, r.selectionEnd)).toBe("url");
    expect(applyMarkdown("link", "https://a.bd", 0, 12).value).toBe("[](https://a.bd)");
  });
  it("fences a code block on its own lines", () => {
    const r = applyMarkdown("codeblock", "text: run it", 6, 12);
    expect(r.value).toBe("text: \n```\nrun it\n```");
    expect(r.value.slice(r.selectionStart, r.selectionEnd)).toBe("run it");
  });
});
