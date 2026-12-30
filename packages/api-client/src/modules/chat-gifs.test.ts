import { describe, expect, it, vi } from "vitest";
import type { Http } from "../http";
import { httpGifs, toGifResult, type KlipyItem } from "./chat-gifs";

const item = (slug: string): KlipyItem => ({
  id: 1,
  slug,
  title: " Dipjol ",
  file: {
    md: { gif: { url: `https://static.klipy.com/ii/${slug}/md.gif`, width: 480, height: 270 }, webp: { url: `https://static.klipy.com/ii/${slug}/md.webp`, width: 480, height: 270 } },
    sm: { webp: { url: `https://static.klipy.com/ii/${slug}/sm.webp`, width: 220, height: 124 } },
  },
});
const client = (get = vi.fn(async () => ({ key: "k 1" }))) => ({ http: { get } as unknown as Http, get });
const answer = (body: unknown, status = 200) => vi.fn(async (_url: string) => Response.json(body, { status }));

describe("toGifResult", () => {
  it("sends the medium WebP and shows the small one", () => {
    expect(toGifResult(item("a"))).toEqual({ id: "a", title: "Dipjol", url: "https://static.klipy.com/ii/a/md.webp", previewUrl: "https://static.klipy.com/ii/a/sm.webp", width: 480, height: 270 });
  });
  it("skips anything without a picture, such as an ad", () => {
    expect(toGifResult({ slug: "x" })).toBeNull();
    expect(toGifResult({ slug: "x", file: { md: {} } })).toBeNull();
  });
});

describe("httpGifs", () => {
  it("searches KLIPY with the filter on, keeps its order and gives the next page", async () => {
    const { http, get } = client();
    const fetcher = answer({ result: true, data: { data: [item("b"), item("a")], has_next: true } });
    const page = await httpGifs(http, { q: " bangla meme " }, fetcher as unknown as typeof fetch);
    expect(page.items.map((g) => g.id)).toEqual(["b", "a"]);
    expect(page.nextPage).toBe(2);
    const url = new URL(fetcher.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe("https://api.klipy.com/api/v1/k%201/gifs/search");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: "bangla meme", page: "1", content_filter: "high" });
    // The key is asked for once.
    await httpGifs(http, { q: "bangla meme", page: 2 }, fetcher as unknown as typeof fetch);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("asks for what is trending in Bangladesh without a search", async () => {
    const fetcher = answer({ result: true, data: { data: [], has_next: false } });
    expect(await httpGifs(client().http, {}, fetcher as unknown as typeof fetch)).toEqual({ items: [], nextPage: null });
    const url = new URL(fetcher.mock.calls[0]![0]);
    expect(url.pathname.endsWith("/gifs/trending")).toBe(true);
    expect(url.searchParams.get("locale")).toBe("bn_BD");
  });

  it("explains a used-up limit and other failures without showing the key", async () => {
    await expect(httpGifs(client().http, {}, answer({}, 429) as unknown as typeof fetch)).rejects.toThrow("too many searches");
    await expect(httpGifs(client().http, {}, answer({ result: false }, 404) as unknown as typeof fetch)).rejects.toThrow("did not answer");
    const down = vi.fn(async () => Promise.reject(new TypeError("https://api.klipy.com/api/v1/k 1/")));
    await expect(httpGifs(client().http, {}, down as unknown as typeof fetch)).rejects.toThrow(/^Could not reach the GIF library/);
  });

  it("asks for the key again after a failure", async () => {
    const get = vi.fn(async () => ({ key: "k" })).mockRejectedValueOnce(new Error("not set up"));
    const { http } = client(get);
    const fetcher = answer({ result: true, data: { data: [], has_next: false } }) as unknown as typeof fetch;
    await expect(httpGifs(http, {}, fetcher)).rejects.toThrow("not set up");
    await expect(httpGifs(http, {}, fetcher)).resolves.toEqual({ items: [], nextPage: null });
  });
});
