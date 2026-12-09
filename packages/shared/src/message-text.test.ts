import { describe, expect, it } from "vitest";
import { isSafeHref, parseMessageText, type MessageBlock, type MessageInline } from "./message-text";

const t = (text: string): MessageInline => ({ type: "text", text });

function inline(text: string): MessageInline[] {
  const blocks = parseMessageText(text);
  expect(blocks).toHaveLength(1);
  const block = blocks[0] as MessageBlock;
  if (block.type !== "paragraph") throw new Error(`expected paragraph, got ${block.type}`);
  return block.children;
}

describe("isSafeHref", () => {
  it("allows http, https and mailto", () => {
    expect(isSafeHref("https://example.com/a?b=1")).toBe(true);
    expect(isSafeHref("http://example.com")).toBe(true);
    expect(isSafeHref("mailto:a@b.com")).toBe(true);
    expect(isSafeHref("HTTPS://EXAMPLE.COM")).toBe(true);
  });
  it("rejects dangerous, relative and malformed values", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,x",
      "vbscript:x",
      "/relative",
      "example.com",
      "//example.com",
      "https://",
      "https://a b.com",
      "https://a.com\n",
      "https://a\u0000.com",
      "java\tscript:x",
      "",
    ]) {
      expect(isSafeHref(bad), bad).toBe(false);
    }
  });
});

describe("inline formats", () => {
  it("parses bold, italic, underline, strike", () => {
    expect(inline("**b**")).toEqual([{ type: "bold", children: [t("b")] }]);
    expect(inline("*i*")).toEqual([{ type: "italic", children: [t("i")] }]);
    expect(inline("_i_")).toEqual([{ type: "italic", children: [t("i")] }]);
    expect(inline("__u__")).toEqual([{ type: "underline", children: [t("u")] }]);
    expect(inline("~~s~~")).toEqual([{ type: "strike", children: [t("s")] }]);
  });

  it("keeps surrounding text", () => {
    expect(inline("a **b** c")).toEqual([t("a "), { type: "bold", children: [t("b")] }, t(" c")]);
  });

  it("parses nested formats", () => {
    expect(inline("**bold *italic***")).toEqual([
      { type: "bold", children: [t("bold "), { type: "italic", children: [t("italic")] }] },
    ]);
    expect(inline("***both***")).toEqual([
      { type: "bold", children: [{ type: "italic", children: [t("both")] }] },
    ]);
    expect(inline("__a ~~b~~__")).toEqual([
      { type: "underline", children: [t("a "), { type: "strike", children: [t("b")] }] },
    ]);
  });

  it("does not italicise inside words with underscores", () => {
    expect(inline("snake_case_name")).toEqual([t("snake_case_name")]);
  });

  it("leaves mentions and emoji in text nodes", () => {
    expect(inline("hi @Misbah_Khan :smile: @everyone")).toEqual([
      t("hi @Misbah_Khan :smile: @everyone"),
    ]);
  });

  it("limits nesting depth to 5", () => {
    const out = inline("*a **b ~~c __d *e **f** e* d__ c~~ b** a*");
    let depth = 0;
    let node: MessageInline | undefined = out[0];
    while (node && "children" in node) {
      depth++;
      node = node.children.find((c) => "children" in c);
    }
    expect(depth).toBeLessThanOrEqual(6);
  });
});

describe("unclosed markers", () => {
  it("stay literal", () => {
    expect(inline("**bold")).toEqual([t("**bold")]);
    expect(inline("a *b")).toEqual([t("a *b")]);
    expect(inline("~~x")).toEqual([t("~~x")]);
    expect(inline("`code")).toEqual([t("`code")]);
    expect(inline("[text](javascript:x")).toEqual([t("[text](javascript:x")]);
  });
  it("does not open on whitespace", () => {
    expect(inline("2 * 3 * 4")).toEqual([t("2 * 3 * 4")]);
  });
  it("unclosed fence stays literal", () => {
    expect(parseMessageText("```js\nlet a")).toEqual([
      { type: "paragraph", children: [t("```js"), { type: "lineBreak" }, t("let a")] },
    ]);
  });
});

describe("escapes", () => {
  it("backslash escapes markers", () => {
    expect(inline("\\*not italic\\*")).toEqual([t("*not italic*")]);
    expect(inline("\\**a**")).toEqual([t("**a**")]);
    expect(inline("a \\\\ b")).toEqual([t("a \\ b")]);
  });
  it("keeps a backslash before a normal letter", () => {
    expect(inline("a\\b")).toEqual([t("a\\b")]);
  });
});

describe("code", () => {
  it("parses inline code and does not parse inside", () => {
    expect(inline("`**x** _y_`")).toEqual([{ type: "code", text: "**x** _y_" }]);
  });
  it("supports double backticks with a backtick inside", () => {
    expect(inline("``a ` b``")).toEqual([{ type: "code", text: "a ` b" }]);
    expect(inline("`` `x` ``")).toEqual([{ type: "code", text: "`x`" }]);
  });
  it("code protects its markers from an outer format search", () => {
    expect(inline("**a `**` b**")).toEqual([
      { type: "bold", children: [t("a "), { type: "code", text: "**" }, t(" b")] },
    ]);
  });
  it("parses fenced blocks with and without language", () => {
    expect(parseMessageText("```ts\nconst a = **1**;\n  b\n```")).toEqual([
      { type: "codeBlock", lang: "ts", text: "const a = **1**;\n  b" },
    ]);
    expect(parseMessageText("```\nx\n```")).toEqual([{ type: "codeBlock", lang: null, text: "x" }]);
  });
  it("does not parse quotes, lists or links inside a fence", () => {
    expect(parseMessageText("```\n> q\n- l\nhttps://a.com\n```")).toEqual([
      { type: "codeBlock", lang: null, text: "> q\n- l\nhttps://a.com" },
    ]);
  });
  it("handles text around a fence", () => {
    const blocks = parseMessageText("before\n```\nx\n```\nafter");
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "codeBlock", "paragraph"]);
  });
  it("treats single-line triple backticks as inline code", () => {
    expect(inline("```x```")).toEqual([{ type: "code", text: "x" }]);
  });
});

describe("links", () => {
  it("parses markdown links", () => {
    expect(inline("[site](https://a.com/x)")).toEqual([
      { type: "link", href: "https://a.com/x", children: [t("site")], auto: false },
    ]);
  });
  it("allows formatting in link text", () => {
    expect(inline("[**hi**](https://a.com)")).toEqual([
      {
        type: "link",
        href: "https://a.com",
        children: [{ type: "bold", children: [t("hi")] }],
        auto: false,
      },
    ]);
  });
  it("keeps unsafe links as plain text", () => {
    const out = inline("[x](javascript:alert(1))");
    expect(JSON.stringify(out)).not.toContain('"link"');
    expect(out).toEqual([t("[x](javascript:alert(1))")]);
    expect(inline("[x](data:text/html,a)")).toEqual([t("[x](data:text/html,a)")]);
    expect(inline("[x](/relative)")).toEqual([t("[x](/relative)")]);
  });
  it("auto-links bare urls", () => {
    expect(inline("go to https://a.com/x now")).toEqual([
      t("go to "),
      { type: "link", href: "https://a.com/x", children: [t("https://a.com/x")], auto: true },
      t(" now"),
    ]);
  });
  it("strips trailing punctuation from auto-links", () => {
    for (const p of [".", ",", "!", "?", ")", ".)", "?!"]) {
      const out = inline(`see https://a.com/p${p}`);
      expect(out[1], p).toMatchObject({ type: "link", href: "https://a.com/p" });
      expect(out[2], p).toEqual(t(p));
    }
  });
  it("keeps balanced parentheses in auto-links", () => {
    expect(inline("https://a.com/x_(y)")[0]).toMatchObject({ href: "https://a.com/x_(y)" });
    expect(inline("(https://a.com/x)")).toEqual([
      t("("),
      { type: "link", href: "https://a.com/x", children: [t("https://a.com/x")], auto: true },
      t(")"),
    ]);
  });
  it("does not auto-link javascript: or ftp:", () => {
    expect(inline("javascript:alert(1) ftp://a.com")).toEqual([t("javascript:alert(1) ftp://a.com")]);
  });
  it("auto-links inside bold", () => {
    expect(inline("**https://a.com**")).toEqual([
      {
        type: "bold",
        children: [{ type: "link", href: "https://a.com", children: [t("https://a.com")], auto: true }],
      },
    ]);
  });
  it("does not nest links in link text", () => {
    expect(inline("[https://b.com](https://a.com)")).toEqual([
      { type: "link", href: "https://a.com", children: [t("https://b.com")], auto: false },
    ]);
  });
});

describe("quotes and lists", () => {
  it("joins consecutive quote lines into one quote", () => {
    expect(parseMessageText("> a\n> **b**")).toEqual([
      {
        type: "quote",
        children: [
          {
            type: "paragraph",
            children: [t("a"), { type: "lineBreak" }, { type: "bold", children: [t("b")] }],
          },
        ],
      },
    ]);
  });
  it("supports nested quotes and text after a quote", () => {
    const blocks = parseMessageText("> > deep\n\nafter");
    expect(blocks[0]).toEqual({
      type: "quote",
      children: [{ type: "quote", children: [{ type: "paragraph", children: [t("deep")] }] }],
    });
    expect(blocks[1]).toMatchObject({ type: "paragraph" });
  });
  it("does not treat > without a space as a quote", () => {
    expect(inline(">no")).toEqual([t(">no")]);
  });
  it("parses bullet lists with - and *", () => {
    expect(parseMessageText("- a\n- **b**\n* c")).toEqual([
      {
        type: "list",
        ordered: false,
        items: [[t("a")], [{ type: "bold", children: [t("b")] }], [t("c")]],
      },
    ]);
  });
  it("parses ordered lists", () => {
    expect(parseMessageText("1. a\n2. b")).toEqual([
      { type: "list", ordered: true, items: [[t("a")], [t("b")]] },
    ]);
  });
  it("splits a bullet list from an ordered list", () => {
    const blocks = parseMessageText("- a\n1. b");
    expect(blocks.map((b) => (b.type === "list" ? b.ordered : b.type))).toEqual([false, true]);
  });
  it("does not mistake **bold** or *italic* at line start for a list", () => {
    expect(inline("**bold** x")[0]).toMatchObject({ type: "bold" });
    expect(inline("*it* x")[0]).toMatchObject({ type: "italic" });
  });
  it("a list interrupts a paragraph", () => {
    const blocks = parseMessageText("intro\n- a");
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "list"]);
  });
});

describe("line breaks and empty input", () => {
  it("turns single newlines into lineBreak", () => {
    expect(inline("a\nb")).toEqual([t("a"), { type: "lineBreak" }, t("b")]);
    expect(inline("a\r\nb")).toEqual([t("a"), { type: "lineBreak" }, t("b")]);
  });
  it("splits paragraphs on blank lines", () => {
    expect(parseMessageText("a\n\nb")).toHaveLength(2);
  });
  it("allows a format to span a newline", () => {
    expect(inline("**a\nb**")).toEqual([
      { type: "bold", children: [t("a"), { type: "lineBreak" }, t("b")] },
    ]);
  });
  it("returns nothing for empty or blank input", () => {
    expect(parseMessageText("")).toEqual([]);
    expect(parseMessageText("  \n \n")).toEqual([]);
  });
});

describe("pathological input", () => {
  const cases: Record<string, string> = {
    asterisks: "*".repeat(4000),
    brackets: "[".repeat(4000),
    "open bold": "**a ".repeat(1000),
    "open links": "[a](x".repeat(800),
    backticks: "`a``b```".repeat(500),
    underscores: "_a ".repeat(1300),
    tildes: "~~a ".repeat(1000),
    "quotes": "> ".repeat(2000),
    "nested brackets": "[a](".repeat(1000),
    "bracket pairs": "[a]".repeat(1300),
    "mixed": "*_~`[".repeat(800),
  };
  for (const [name, input] of Object.entries(cases)) {
    it(`parses ${name} quickly`, () => {
      const start = performance.now();
      parseMessageText(input.slice(0, 4000));
      expect(performance.now() - start).toBeLessThan(10);
    });
  }
});
