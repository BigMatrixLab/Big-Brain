// @vitest-environment happy-dom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownView } from "./markdown-view";
import { outline } from "./markdown-outline";

const html = (source: string, onToggleTask?: (i: number, c: boolean) => void) =>
  renderToStaticMarkup(createElement(MarkdownView, { source, onToggleTask }));

describe("MarkdownView", () => {
  it("renders no script element and no javascript: link", () => {
    const out = html("<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n<img src=x onerror=alert(1)>");
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toMatch(/<img/i);
    expect(out).toContain("&lt;script&gt;");
  });
  it("opens safe links in a new tab and drops other schemes", () => {
    const out = html("[a](https://x.y) [b](mailto:a@b.c) [c](ftp://x.y)");
    expect(out).toContain('href="https://x.y"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('href="mailto:a@b.c"');
    expect(out).not.toContain("ftp:");
  });
  it("allows https images only, lazy loaded", () => {
    expect(html("![a](https://x.y/a.png)")).toContain('loading="lazy"');
    expect(html("![a](http://x.y/a.png)")).not.toContain("<img");
  });
  it("puts the outline ids on headings", () => {
    const src = "# Plan\n## Scope\n## Scope\n```\n# no\n```";
    const out = html(src);
    for (const item of outline(src)) expect(out).toContain(`id="${item.id}"`);
  });
  it("renders task checkboxes, enabled only with a handler", () => {
    expect(html("- [ ] a\n- [x] b")).toMatch(/disabled/);
    const live = html("- [ ] a\n- [x] b", () => {});
    expect(live).not.toMatch(/disabled/);
    expect(live).toContain("checked");
  });
  it("wraps tables and adds a copy button to code blocks", () => {
    const out = html("|a|b|\n|-|-|\n|1|2|\n\n```\ncode\n```");
    expect(out).toContain("bb-mdoc__table");
    expect(out).toContain('aria-label="Copy code"');
  });
});
