import type { GifKey, GifPage, GifResult } from "@big-brain/types";
import { ApiError } from "../errors";
import { qs, type Http } from "../http";
import { mockRead } from "../mock/transport";

/*
 * The GIF library is KLIPY. Its terms ask for calls straight from the person's browser, with results shown in the order
 * they come and pictures loaded from its own addresses (decision 0025). Our API only hands out the app key.
 */

export interface GifOptions {
  q?: string;
  /** Starts at 1. */
  page?: number;
}

const KLIPY = "https://api.klipy.com/api/v1";
const PER_PAGE = 24;
/** Trending for people in Bangladesh. A search follows the language of its own words. */
const LOCALE = "bn_BD";

interface KlipyFile {
  url?: string;
  width?: number;
  height?: number;
}
type KlipySize = Partial<Record<"webp" | "gif", KlipyFile>>;
export interface KlipyItem {
  id?: number | string;
  slug?: string;
  title?: string;
  file?: Partial<Record<"hd" | "md" | "sm" | "xs", KlipySize>>;
}
interface KlipyBody {
  result?: boolean;
  data?: { data?: KlipyItem[]; has_next?: boolean };
}

/** The picture to send (medium) and a small one for the grid. WebP first: the same animation at a fraction of the size. */
export function toGifResult(item: KlipyItem): GifResult | null {
  const best = (...sizes: ("hd" | "md" | "sm" | "xs")[]) => {
    for (const size of sizes) for (const kind of ["webp", "gif"] as const) if (item.file?.[size]?.[kind]?.url) return item.file[size][kind];
    return undefined;
  };
  const full = best("md", "hd", "sm");
  const small = best("sm", "xs", "md");
  const id = item.slug ?? item.id;
  if (!id || !full?.url || !small?.url) return null;
  const side = (n: number | undefined) => Math.min(4000, Math.max(1, Math.round(Number(n) || 200)));
  return { id: String(id).slice(0, 100), title: ((item.title ?? "").trim() || "GIF").slice(0, 200), url: full.url, previewUrl: small.url, width: side(full.width), height: side(full.height) };
}

const keys = new WeakMap<Http, Promise<string>>();

/** Asked for once per visit. A failure is not kept, so Retry asks again. */
function appKey(http: Http): Promise<string> {
  let key = keys.get(http);
  if (!key) {
    key = http.get<GifKey>("/v1/chat/gifs/key").then((r) => r.key);
    keys.set(http, key);
    key.catch(() => keys.delete(http));
  }
  return key;
}

export async function httpGifs(http: Http, options: GifOptions = {}, doFetch: typeof fetch = globalThis.fetch): Promise<GifPage> {
  const key = await appKey(http);
  const q = options.q?.trim();
  const page = options.page ?? 1;
  const query = qs({ q: q || undefined, page, per_page: PER_PAGE, content_filter: "high", format_filter: "webp,gif", locale: q ? undefined : LOCALE });
  let response: Response;
  try {
    response = await doFetch(`${KLIPY}/${encodeURIComponent(key)}/gifs/${q ? "search" : "trending"}${query}`, { headers: { accept: "application/json" } });
  } catch {
    throw new ApiError("network_error", "Could not reach the GIF library. Check your connection and try again.", 0);
  }
  const body = (await response.json().catch(() => null)) as KlipyBody | null;
  if (response.status === 429) throw new ApiError("server_error", "The GIF library has had too many searches. Try again in a while.", 429);
  if (!response.ok || !body?.result) throw new ApiError("server_error", "The GIF library did not answer. Try again in a moment.", response.status);
  const items = (body.data?.data ?? []).map(toGifResult).filter((g): g is GifResult => g !== null);
  return { items, nextPage: body.data?.has_next ? page + 1 : null };
}

const TITLES = ["Bangla cinema: ki chai?", "Mosharraf Karim: what?", "Natok kom koro", "Valo hoye jao", "Cricket six", "Bangla meme: cha time", "Hera Pheri: mast plan hai", "Bollywood dance", "Happy dance", "Thumbs up", "Deadline panic", "Well done"];
const HUES = [20, 48, 140, 200, 260, 320];

function swatch(label: string, hue: number, w: number, h: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${hue} 70% 80%)"/><text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(h / 10)}" text-anchor="middle" fill="hsl(${hue} 40% 25%)">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Offline stand-ins so the picker can be clicked through without the GIF library key. Any word of the search may match. */
export function mockGifs(options: GifOptions = {}): Promise<GifPage> {
  return mockRead(() => {
    const words = (options.q ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all: GifResult[] = TITLES.map((title, i) => ({
      id: `mock-gif-${i}`,
      title,
      url: swatch(title, HUES[i % HUES.length]!, 320, 200 + (i % 3) * 40),
      previewUrl: swatch(title, HUES[i % HUES.length]!, 160, 100 + (i % 3) * 20),
      width: 320,
      height: 200 + (i % 3) * 40,
    })).filter((g) => words.length === 0 || words.some((w) => g.title.toLowerCase().includes(w)));
    return { items: all, nextPage: null };
  });
}
