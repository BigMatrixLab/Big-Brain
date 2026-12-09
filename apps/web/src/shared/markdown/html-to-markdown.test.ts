// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { pasteToMarkdown } from "./html-to-markdown";

const paste = (html: string, text = "") => pasteToMarkdown({ text, html });

describe("pasteToMarkdown", () => {
  it("never alters plain text", () => {
    const md = "# Title\n\n- [ ] a\n**b**";
    expect(pasteToMarkdown({ text: md })).toBe(md);
    expect(pasteToMarkdown({ text: md, html: "<div><span>x</span></div>" })).toBe(md);
  });
  it("converts headings, inline marks and links", () => {
    expect(paste("<h2>Hi</h2><p>A <strong>b</strong> <em>c</em> <del>d</del> <code>e</code> <a href='https://x.y'>l</a></p>")).toBe(
      "## Hi\n\nA **b** *c* ~~d~~ `e` [l](https://x.y)",
    );
  });
  it("converts nested lists", () => {
    expect(paste("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol><li>x</li><li>y</li></ol>")).toBe("- a\n  - b\n- c\n\n1. x\n2. y");
  });
  it("converts tables, quotes, code, hr and images", () => {
    expect(paste("<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2|3</td></tr></table>")).toBe("| A | B |\n| --- | --- |\n| 1 | 2\\|3 |");
    expect(paste("<blockquote><p>q</p></blockquote><hr><pre><code class='language-ts'>let a = 1;</code></pre>")).toBe("> q\n\n---\n\n```ts\nlet a = 1;\n```");
    expect(paste("<p><img src='https://x.y/a.png' alt='pic'></p><b>bold</b>")).toBe("![pic](https://x.y/a.png)\n\n**bold**");
  });
  it("drops scripts and styles but keeps wrapper text", () => {
    expect(paste("<style>p{}</style><script>x()</script><div><span>kept</span> <b>b</b></div>")).toBe("kept **b**");
  });
  it("keeps the original text when the html adds no formatting", () => {
    expect(paste("<b style='font-weight:normal'>Hello there</b>", "Hello there")).toBe("Hello there");
  });
});
