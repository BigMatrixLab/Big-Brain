import { describe, expect, it } from "vitest";
import { linkify } from "./linkify";

const links = (text: string) => linkify(text).filter((p) => p.href).map((p) => p.href);

describe("linkify", () => {
  it("leaves plain text as one part", () => {
    expect(linkify("hello there")).toEqual([{ text: "hello there" }]);
    expect(linkify("")).toEqual([{ text: "" }]);
  });

  it("links a web address and keeps the text around it", () => {
    expect(linkify("open https://ops.big-matrix.com/projects/ now")).toEqual([
      { text: "open " },
      { text: "https://ops.big-matrix.com/projects/", href: "https://ops.big-matrix.com/projects/" },
      { text: " now" },
    ]);
  });

  it("links several addresses and http as well as https", () => {
    expect(links("a http://x.com b https://y.com/z?q=1#top c")).toEqual(["http://x.com", "https://y.com/z?q=1#top"]);
  });

  it("leaves sentence punctuation outside the link", () => {
    expect(links("see https://a.com/x.")).toEqual(["https://a.com/x"]);
    expect(links("is it https://a.com/x?")).toEqual(["https://a.com/x"]);
    expect(links("(https://a.com/x)")).toEqual(["https://a.com/x"]);
    expect(links("https://a.com/x, then")).toEqual(["https://a.com/x"]);
    expect(linkify("see https://a.com/x.").at(-1)).toEqual({ text: "." });
  });

  it("keeps a bracket that the address itself opened", () => {
    expect(links("https://en.wikipedia.org/wiki/Foo_(bar)")).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)"]);
  });

  it("does not link other schemes or a bare scheme", () => {
    expect(links("javascript:alert(1) and data:text/html,x and ftp://a.com")).toEqual([]);
    expect(links("just https:// here")).toEqual([]);
  });

  it("never changes the message text", () => {
    const text = "a https://x.com/y. b (https://z.com) c";
    expect(linkify(text).map((p) => p.text).join("")).toBe(text);
  });
});
