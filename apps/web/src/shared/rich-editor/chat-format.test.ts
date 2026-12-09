import type { JSONContent } from "@tiptap/core";
import { parseMessageText } from "@big-brain/shared";
import { describe, expect, it } from "vitest";
import { chatTextToDoc, docToChatText, plainToInline } from "./chat-format";
import { CHAT_CORPUS } from "./chat-format.corpus";

const roundTrip = (text: string): string => docToChatText(chatTextToDoc(text));

describe("chat format round trip", () => {
  it("has a corpus of at least 40 messages", () => {
    expect(CHAT_CORPUS.length).toBeGreaterThanOrEqual(40);
  });

  for (const [i, original] of CHAT_CORPUS.entries()) {
    it(`reads back the same message #${i + 1}: ${original.slice(0, 40).replace(/\n/g, "\\n")}`, () => {
      const out = roundTrip(original);
      expect(parseMessageText(out)).toEqual(parseMessageText(original));
      // Writing is stable: a second pass changes nothing.
      expect(roundTrip(out)).toBe(out);
    });
  }

  it("keeps simple messages byte for byte", () => {
    for (const same of ["Hello team", "**bold** and *it*", "- a\n- b", "1. a\n2. b", "> q", "```\ncode\n```", "Hi @sara", "snake_case_name", "a * b"]) {
      expect(roundTrip(same)).toBe(same);
    }
  });
});

describe("chat format normalisation", () => {
  it("empty text is an empty paragraph and writes ''", () => {
    expect(chatTextToDoc("")).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
    expect(docToChatText(chatTextToDoc(""))).toBe("");
    expect(roundTrip("   \n\n  ")).toBe("");
  });

  it("trims the text and drops empty blocks", () => {
    expect(roundTrip("  hello  ")).toBe("hello");
    const doc = { type: "doc", content: [{ type: "paragraph" }, { type: "paragraph", content: [{ type: "text", text: "x" }] }, { type: "paragraph" }, { type: "codeBlock" }] };
    expect(docToChatText(doc)).toBe("x");
  });

  it("writes _x_ as *x*", () => {
    expect(roundTrip("an _it_ word")).toBe("an *it* word");
  });

  it("separates same-kind blocks with a blank line and others with one newline", () => {
    const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
    const list = (t: string) => ({ type: "bulletList", content: [{ type: "listItem", content: [p(t)] }] });
    expect(docToChatText({ type: "doc", content: [p("a"), p("b")] })).toBe("a\n\nb");
    expect(docToChatText({ type: "doc", content: [p("a"), list("b"), p("c")] })).toBe("a\n- b\nc");
    expect(docToChatText({ type: "doc", content: [list("a"), list("b")] })).toBe("- a\n\n- b");
    expect(docToChatText({ type: "doc", content: [{ type: "blockquote", content: [p("a")] }, { type: "blockquote", content: [p("b")] }] })).toBe("> a\n\n> b");
  });

  it("escapes plain characters that would format, and only those", () => {
    const text = (t: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
    expect(docToChatText(text("a*b*c"))).toBe("a\\*b\\*c");
    expect(docToChatText(text("2 * 3"))).toBe("2 * 3");
    expect(docToChatText(text("snake_case"))).toBe("snake_case");
    expect(docToChatText(text("_lead"))).toBe("\\_lead");
    expect(docToChatText(text("`tick`"))).toBe("\\`tick\\`");
    expect(docToChatText(text("[x](https://a.com)"))).toBe("\\[x\\](https://a.com)");
    expect(docToChatText(text("- not a list"))).toBe("\\- not a list");
    expect(docToChatText(text("1. not a list"))).toBe("1\\. not a list");
    expect(docToChatText(text("> not a quote"))).toBe("\\> not a quote");
    expect(docToChatText(text("~~x~~"))).toBe("\\~\\~x\\~\\~");
    // And every escaped text reads back as the same plain text.
    for (const t of ["a*b*c", "_lead", "`tick`", "- not a list", "1. not a list", "> not a quote", "~~x~~", "[x](https://a.com)", "back\\slash"]) {
      expect(parseMessageText(docToChatText(text(t)))).toEqual([{ type: "paragraph", children: [{ type: "text", text: t === "[x](https://a.com)" ? "[x](" : t }, ...(t === "[x](https://a.com)" ? [{ type: "link", href: "https://a.com", auto: true, children: [{ type: "text", text: "https://a.com" }] }, { type: "text", text: ")" }] : [])] }]);
    }
  });

  it("moves spaces at the edge of a mark outside it", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: " bold ", marks: [{ type: "bold" }] }, { type: "text", text: "x" }] }] };
    expect(docToChatText(doc)).toBe("**bold** x");
  });

  it("drops an underline that touches a letter, keeps others", () => {
    const u = (t: string) => ({ type: "text", text: t, marks: [{ type: "underline" }] });
    const doc = (c: JSONContent[]): JSONContent => ({ type: "doc", content: [{ type: "paragraph", content: c }] });
    expect(docToChatText(doc([{ type: "text", text: "foo" }, u("bar"), { type: "text", text: "baz" }]))).toBe("foobarbaz");
    expect(docToChatText(doc([{ type: "text", text: "foo " }, u("bar"), { type: "text", text: " baz" }]))).toBe("foo __bar__ baz");
  });

  it("writes a link with its own address as the bare address", () => {
    const link = (t: string, href: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t, marks: [{ type: "link", attrs: { href } }] }] }] });
    expect(docToChatText(link("https://a.com/x", "https://a.com/x"))).toBe("https://a.com/x");
    expect(docToChatText(link("site", "https://a.com/x"))).toBe("[site](https://a.com/x)");
    expect(docToChatText(link("site", "https://a.com/(x)"))).toBe("site");
  });

  it("fences code longer than any backtick run inside it", () => {
    const code = (t: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t, marks: [{ type: "code" }] }] }] });
    expect(docToChatText(code("a`b"))).toBe("``a`b``");
    expect(docToChatText(code("`x"))).toBe("`` `x ``");
  });

  it("keeps a closing fence inside code from ending the block", () => {
    const doc = { type: "doc", content: [{ type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text: "a\n```\nb" }] }] };
    const out = docToChatText(doc);
    const blocks = parseMessageText(out);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "codeBlock" });
  });

  it("turns plain text into hard breaks, never into markup", () => {
    expect(plainToInline("a\r\nb\n\nc")).toEqual([
      { type: "text", text: "a" },
      { type: "hardBreak" },
      { type: "text", text: "b" },
      { type: "hardBreak" },
      { type: "hardBreak" },
      { type: "text", text: "c" },
    ]);
    expect(plainToInline("**x**")).toEqual([{ type: "text", text: "**x**" }]);
  });
});
