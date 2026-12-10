import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MessageText } from "./message-text";

const html = (text: string, mentions: { id: string; handle: string }[] = []) =>
  renderToStaticMarkup(<MessageText text={text} mentions={mentions} />);

describe("MessageText", () => {
  it("renders formatting", () => {
    const out = html("**b** *i* __u__ ~~s~~ `c`");
    expect(out).toContain("<strong>b</strong>");
    expect(out).toContain("<em>i</em>");
    expect(out).toContain("<u>u</u>");
    expect(out).toContain("<s>s</s>");
    expect(out).toContain('<code class="bb-md__code">c</code>');
  });

  it("makes safe links open in a new tab and keeps unsafe ones as text", () => {
    const ok = html("[Big-Matrix](https://big-matrix.com)");
    expect(ok).toContain('href="https://big-matrix.com"');
    expect(ok).toContain('rel="noopener noreferrer nofollow"');
    expect(html("[x](javascript:alert(1))")).not.toContain("<a ");
  });

  it("renders quotes, lists and code blocks", () => {
    const out = html("> q\n- a\n- b\n```\nx\n```");
    expect(out).toContain("<blockquote");
    expect(out).toContain("<ul");
    expect(out).toContain("<pre");
  });

  it("tints mentions in plain text but not inside code", () => {
    const mentions = [{ id: "u1", handle: "Nadia" }];
    expect(html("hi @Nadia", mentions)).toContain("bb-mention");
    expect(html("`@Nadia`", mentions)).not.toContain("bb-mention");
  });

  it("never outputs raw HTML from the message", () => {
    expect(html("<script>alert(1)</script>")).not.toContain("<script>");
  });

  it("turns known card references into chips and leaves the rest as text", () => {
    const cards = { "SCR-42": { title: "Export dialog", href: "/projects/board/?id=p&card=SCR-42", listName: "Done", done: true } };
    const out = renderToStaticMarkup(<MessageText text="Fixed scr-42 and XSCR-42, LED-1 next" cards={cards} />);
    expect(out).toContain('href="/projects/board/?id=p&amp;card=SCR-42"');
    expect(out).toContain("Export dialog");
    expect(out).toContain("(Done)");
    expect(out.match(/<a /g)).toHaveLength(1);
    expect(out).toContain("XSCR-42, LED-1 next");
    // Inside code it stays code.
    expect(renderToStaticMarkup(<MessageText text="`SCR-42`" cards={cards} />)).not.toContain("<a ");
  });
});
