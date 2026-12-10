import type { ChatLinkPreview } from "@big-brain/types";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { linkPreviewQuery } from "@big-brain/validation";
import { HttpError, notFound, rateLimited } from "../../common/errors";
import type { AppEnv } from "../../env";
import { requireViewer } from "../../common/session";
import { parseQuery } from "../../common/validate";

/**
 * Link previews. The server reads the page once (first 64 KB), keeps the title, description and site name for 7 days,
 * and the browser only ever talks to us. Nothing here renders or processes images, so it fits the free plan.
 */
export const linkPreviewRoutes = new Hono<AppEnv>();

const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 3000;
const MAX_REDIRECTS = 3;
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 24 * 60 * 60 * 1000;
export const PREVIEWS_PER_MINUTE = 30;

/**
 * An address we may fetch: https, a real host name (no IPs, no internal names), the default port, no sign-in details.
 * Names that resolve to private addresses are not caught here: Cloudflare Workers do not route `fetch` to private or loopback ranges, which is what keeps those out.
 */
export function safePreviewUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || host.startsWith("[") || /^[0-9.]+$/.test(host)) return null;
  if (/(^|\.)(localhost|local|internal|localdomain|lan|home|corp|intranet)$/.test(host)) return null;
  url.hash = "";
  return url;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };

function decode(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function metaContent(head: string, keys: string[]): string | null {
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (!name || !keys.includes(name)) continue;
    const content = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag);
    const value = decode(content?.[1] ?? content?.[2] ?? "");
    if (value) return value;
  }
  return null;
}

/** Title, description and site name from the start of an HTML page. Open Graph first, then the plain tags. */
export function parsePreview(html: string, url: URL): Omit<ChatLinkPreview, "url"> | null {
  const head = html.slice(0, MAX_BYTES);
  const title = metaContent(head, ["og:title", "twitter:title"]) ?? decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "");
  if (!title) return null;
  return {
    title: title.slice(0, 200),
    description: metaContent(head, ["og:description", "twitter:description", "description"])?.slice(0, 300) ?? null,
    siteName: (metaContent(head, ["og:site_name"]) ?? url.hostname.replace(/^www\./, "")).slice(0, 80),
  };
}

async function readStart(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (bytes < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => undefined);
  return text;
}

/** Fetches the page by hand so every redirect is checked again. No cookies, 3 second limit, only the first 64 KB. */
export async function fetchPreview(start: URL, doFetch: typeof fetch = fetch): Promise<Omit<ChatLinkPreview, "url"> | null> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await doFetch(url.toString(), {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: "text/html", "user-agent": "BigBrainLinkPreview/1.0" },
      });
    } catch {
      return null;
    }
    if (res.status >= 300 && res.status < 400) {
      let next: URL | null = null;
      try {
        const where = res.headers.get("location");
        next = where ? safePreviewUrl(new URL(where, url).toString()) : null;
      } catch {
        next = null; // a malformed Location header
      }
      if (!next) return null;
      url = next;
      continue;
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "").toLowerCase().includes("text/html")) return null;
    return parsePreview(await readStart(res), url);
  }
  return null;
}

// Per Worker instance, so a burst from one person is stopped without a database query. The cache already makes repeats free.
const recent = new Map<string, number[]>();

export function takePreviewSlot(userId: string, now = Date.now(), perMinute = PREVIEWS_PER_MINUTE): boolean {
  const hits = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= perMinute) {
    recent.set(userId, hits);
    return false;
  }
  hits.push(now);
  recent.set(userId, hits);
  return true;
}

linkPreviewRoutes.get("/v1/chat/link-preview", async (c) => {
  const viewer = requireViewer(c);
  if (c.env.LINK_PREVIEWS === "off") throw new HttpError("not_found", "Link previews are turned off.", 404, { disabled: true });
  const { url: raw } = parseQuery(c, linkPreviewQuery);
  const url = safePreviewUrl(raw);
  if (!url) return notFound("That link");
  const key = url.toString();
  const now = Date.now();
  const cached = await c.var.db.select().from(schema.linkPreviews).where(eq(schema.linkPreviews.url, key)).get();
  if (cached && cached.expiresAt > now) {
    if (!cached.found || !cached.title) return notFound("A preview");
    return c.json({ url: key, title: cached.title, description: cached.description, siteName: cached.siteName } satisfies ChatLinkPreview);
  }
  if (!takePreviewSlot(viewer.id, now)) rateLimited("Too many link previews at once. Try again in a minute.");
  const found = await fetchPreview(url);
  const row = {
    url: key,
    title: found?.title ?? null,
    description: found?.description ?? null,
    siteName: found?.siteName ?? null,
    found: found ? 1 : 0,
    fetchedAt: now,
    expiresAt: now + (found ? FOUND_TTL_MS : MISS_TTL_MS),
  };
  await c.var.db.insert(schema.linkPreviews).values(row).onConflictDoUpdate({ target: schema.linkPreviews.url, set: row });
  if (!found) return notFound("A preview");
  return c.json({ url: key, ...found } satisfies ChatLinkPreview);
});
