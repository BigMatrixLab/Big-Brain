import { describe, expect, it } from "vitest";
import { fetchPreview, parsePreview, safePreviewUrl, takePreviewSlot } from "./link-preview";

const page = (head: string) => `<html><head>${head}</head><body>x</body></html>`;
const ok = (html: string, type = "text/html; charset=utf-8") => new Response(html, { status: 200, headers: { "content-type": type } });

describe("safePreviewUrl", () => {
  it("accepts a normal https address and drops the fragment", () => {
    expect(safePreviewUrl("https://example.com/a?b=1#top")?.toString()).toBe("https://example.com/a?b=1");
  });
  it("refuses http, IPs, internal names, ports and sign-in details", () => {
    for (const bad of ["http://example.com", "https://127.0.0.1/", "https://10.0.0.5/x", "https://[::1]/", "https://localhost/", "https://intranet/", "https://db.internal/", "https://printer.local/", "https://example.com:8443/", "https://user:pw@example.com/", "not a url"]) {
      expect(safePreviewUrl(bad), bad).toBeNull();
    }
  });
});

describe("parsePreview", () => {
  const url = new URL("https://www.example.com/post");
  it("prefers Open Graph tags in either attribute order and decodes entities", () => {
    const html = page(`<title>Plain</title><meta content="Tom &amp; Jerry" property="og:title"><meta property='og:description' content='A &quot;nice&quot; page'><meta property="og:site_name" content="Example Co">`);
    expect(parsePreview(html, url)).toEqual({ title: "Tom & Jerry", description: 'A "nice" page', siteName: "Example Co" });
  });
  it("falls back to the title tag, the description meta and the host", () => {
    expect(parsePreview(page(`<title> Hello\n world </title><meta name="description" content="d">`), url)).toEqual({ title: "Hello world", description: "d", siteName: "example.com" });
  });
  it("returns null when there is no title", () => {
    expect(parsePreview(page(""), url)).toBeNull();
  });
});

describe("fetchPreview", () => {
  const start = new URL("https://example.com/");
  it("reads a page and sends no cookies", async () => {
    let init: RequestInit | undefined;
    const got = await fetchPreview(start, async (_u, i) => {
      init = i;
      return ok(page("<title>Hi</title>"));
    });
    expect(got?.title).toBe("Hi");
    expect(init?.redirect).toBe("manual");
    expect(JSON.stringify(init?.headers)).not.toMatch(/cookie/i);
  });
  it("follows a safe redirect but stops at an internal one", async () => {
    const hop = (to: string) => new Response(null, { status: 302, headers: { location: to } });
    const good = await fetchPreview(start, async (u) => (String(u) === "https://example.com/" ? hop("https://www.example.org/x") : ok(page("<title>There</title>"))));
    expect(good?.title).toBe("There");
    const asked: string[] = [];
    const bad = await fetchPreview(start, async (u) => {
      asked.push(String(u));
      return hop("https://169.254.169.254/latest");
    });
    expect(bad).toBeNull();
    expect(asked).toEqual(["https://example.com/"]);
  });
  it("gives up on non-HTML, errors, too many redirects and failures", async () => {
    expect(await fetchPreview(start, async () => ok("{}", "application/json"))).toBeNull();
    expect(await fetchPreview(start, async () => new Response("no", { status: 500, headers: { "content-type": "text/html" } }))).toBeNull();
    expect(await fetchPreview(start, async () => new Response(null, { status: 301, headers: { location: "https://example.com/again" } }))).toBeNull();
    expect(await fetchPreview(start, async () => Promise.reject(new Error("boom")))).toBeNull();
  });
  it("reads only the first 64 KB", async () => {
    const big = `${page("<title>Big</title>")}${"a".repeat(500_000)}`;
    expect((await fetchPreview(start, async () => ok(big)))?.title).toBe("Big");
  });
});

describe("takePreviewSlot", () => {
  it("allows 30 a minute per person, then again after the minute", () => {
    const t = 1_000_000;
    for (let i = 0; i < 30; i++) expect(takePreviewSlot("usr_a", t + i)).toBe(true);
    expect(takePreviewSlot("usr_a", t + 31)).toBe(false);
    expect(takePreviewSlot("usr_b", t + 31)).toBe(true);
    expect(takePreviewSlot("usr_a", t + 61_000)).toBe(true);
  });
});
