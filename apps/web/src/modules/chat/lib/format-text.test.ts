import { describe, expect, it } from "vitest";
import {
  applyFormat,
  makeLink,
  pasteAsLink,
  prefixLines,
  shouldPasteAsLink,
  wrapSelection,
} from "./format-text";

const sel = (r: { value: string; selectionStart: number; selectionEnd: number }) =>
  r.value.slice(r.selectionStart, r.selectionEnd);

describe("wrapSelection", () => {
  it("wraps the selection and keeps it selected", () => {
    const r = wrapSelection("say hello now", 4, 9, "**");
    expect(r.value).toBe("say **hello** now");
    expect(sel(r)).toBe("hello");
  });
  it("inserts a pair with the caret between for an empty selection", () => {
    const r = wrapSelection("ab", 1, 1, "`");
    expect(r.value).toBe("a``b");
    expect([r.selectionStart, r.selectionEnd]).toEqual([2, 2]);
  });
  it("toggles off when markers sit just outside", () => {
    const r = wrapSelection("a **b** c", 4, 5, "**");
    expect(r.value).toBe("a b c");
    expect(sel(r)).toBe("b");
  });
  it("toggles off when the selection includes the markers", () => {
    const r = wrapSelection("a ~~b~~ c", 2, 7, "~~");
    expect(r.value).toBe("a b c");
    expect(sel(r)).toBe("b");
  });
  it("removes an empty pair around the caret", () => {
    expect(wrapSelection("a****b", 3, 3, "**").value).toBe("ab");
  });
  it("italic is not confused with bold", () => {
    const r = wrapSelection("**x**", 2, 3, "*");
    expect(r.value).toBe("***x***");
  });
  it("italic toggles off inside bold italic", () => {
    expect(wrapSelection("***x***", 3, 4, "*").value).toBe("**x**");
  });
  it("underline and strike use their pairs", () => {
    expect(applyFormat("underline", "hi", 0, 2).value).toBe("__hi__");
    expect(applyFormat("strike", "hi", 0, 2).value).toBe("~~hi~~");
  });
});

describe("makeLink", () => {
  it("wraps the selection and selects the url part", () => {
    const r = makeLink("see docs here", 4, 8);
    expect(r.value).toBe("see [docs](url) here");
    expect(sel(r)).toBe("url");
  });
  it("inserts [](url) with the caret between the brackets", () => {
    const r = makeLink("ab", 1, 1);
    expect(r.value).toBe("a[](url)b");
    expect(r.selectionStart).toBe(2);
  });
  it("uses a selected URL as the target", () => {
    const r = makeLink("https://x.com", 0, 13);
    expect(r.value).toBe("[](https://x.com)");
    expect(r.selectionStart).toBe(1);
  });
});

describe("prefixLines", () => {
  it("quotes the line with the caret", () => {
    expect(prefixLines("one\ntwo", 1, 1, "> ").value).toBe("> one\ntwo");
  });
  it("prefixes every touched line", () => {
    const r = prefixLines("a\nb\nc", 0, 3, "- ");
    expect(r.value).toBe("- a\n- b\nc");
  });
  it("toggles off when every line has it", () => {
    expect(prefixLines("- a\n- b", 0, 7, "- ").value).toBe("a\nb");
  });
  it("adds to lines that lack it when only some have it", () => {
    expect(prefixLines("- a\nb", 0, 5, "- ").value).toBe("- a\n- b");
  });
  it("skips blank lines inside a block", () => {
    expect(prefixLines("a\n\nb", 0, 4, "> ").value).toBe("> a\n\n> b");
  });
  it("prefixes an empty single line", () => {
    expect(prefixLines("", 0, 0, "> ").value).toBe("> ");
  });
});

describe("paste as link", () => {
  it("is true for one URL over a selection", () => {
    expect(shouldPasteAsLink("https://example.com/a?b=1", { start: 0, end: 4 })).toBe(true);
    expect(shouldPasteAsLink(" http://x.io \n", { start: 1, end: 3 })).toBe(true);
  });
  it("is false with no selection, text, or several words", () => {
    expect(shouldPasteAsLink("https://example.com", { start: 2, end: 2 })).toBe(false);
    expect(shouldPasteAsLink("hello", { start: 0, end: 3 })).toBe(false);
    expect(shouldPasteAsLink("https://a.com https://b.com", { start: 0, end: 3 })).toBe(false);
    expect(shouldPasteAsLink("ftp://a.com", { start: 0, end: 3 })).toBe(false);
  });
  it("builds [text](url)", () => {
    const r = pasteAsLink("see docs now", 4, 8, "https://x.com");
    expect(r.value).toBe("see [docs](https://x.com) now");
    expect(r.selectionStart).toBe(r.selectionEnd);
    expect(r.value.slice(r.selectionStart)).toBe(" now");
  });
});
