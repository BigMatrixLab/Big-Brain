import type { GifPage, GifResult } from "@big-brain/types";
import { gifQuery } from "@big-brain/validation";
import { Hono } from "hono";
import { HttpError } from "../../common/errors";
import type { AppEnv } from "../../env";
import { requireViewer } from "../../common/session";
import { parseQuery } from "../../common/validate";

/**
 * The GIF library (Giphy). The browser never sees the key: it asks here, we make one request to the provider and
 * return only what the picker needs. One subrequest, no processing, so it fits the free plan's limits.
 */
export const gifRoutes = new Hono<AppEnv>();

const PAGE = 24;

interface GiphyImage {
  url?: string;
  width?: string;
  height?: string;
}
interface GiphyItem {
  id: string;
  title?: string;
  images?: Record<string, GiphyImage | undefined>;
}
interface GiphyBody {
  data?: GiphyItem[];
  pagination?: { total_count?: number; count?: number; offset?: number };
}

export function toGifResult(item: GiphyItem): GifResult | null {
  const full = item.images?.downsized_medium ?? item.images?.original;
  const small = item.images?.fixed_width_small ?? item.images?.fixed_width;
  if (!full?.url || !small?.url) return null;
  return {
    id: item.id,
    title: (item.title ?? "").trim() || "GIF",
    url: full.url,
    previewUrl: small.url,
    width: Number(full.width) || 200,
    height: Number(full.height) || 200,
  };
}

gifRoutes.get("/v1/chat/gifs", async (c) => {
  requireViewer(c);
  const { q, offset } = parseQuery(c, gifQuery);
  const key = c.env.GIPHY_API_KEY;
  if (!key) throw new HttpError("server_error", "GIFs are not set up yet. Ask an admin to add the GIF library key.", 503, { notConfigured: true });
  const search = q.trim();
  const url = new URL(`https://api.giphy.com/v1/gifs/${search ? "search" : "trending"}`);
  url.searchParams.set("api_key", key);
  url.searchParams.set("limit", String(PAGE));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("rating", "pg-13");
  url.searchParams.set("bundle", "messaging_non_clips");
  if (search) url.searchParams.set("q", search);
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new HttpError("server_error", "The GIF library did not answer. Try again in a moment.", 502);
  const body = (await res.json()) as GiphyBody;
  const items = (body.data ?? []).map(toGifResult).filter((g): g is GifResult => g !== null);
  const total = body.pagination?.total_count ?? 0;
  const next = offset + (body.data?.length ?? 0);
  const page: GifPage = { items, nextOffset: (body.data?.length ?? 0) > 0 && next < total ? next : null };
  return c.json(page);
});
