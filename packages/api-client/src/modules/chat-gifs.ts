import type { GifPage, GifResult } from "@big-brain/types";
import { qs, type Http } from "../http";
import { mockRead } from "../mock/transport";

export interface GifOptions {
  q?: string;
  offset?: number;
}

export function httpGifs(http: Http, options: GifOptions = {}): Promise<GifPage> {
  return http.get<GifPage>(`/v1/chat/gifs${qs({ q: options.q?.trim() || undefined, offset: options.offset })}`);
}

const TITLES = ["Happy dance", "Thumbs up", "Mind blown", "Facepalm", "Applause", "Cricket six", "Tea time", "Deadline panic", "Ship it", "Monday mood", "Coffee please", "Well done"];
const HUES = [20, 48, 140, 200, 260, 320];

function swatch(label: string, hue: number, w: number, h: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${hue} 70% 80%)"/><text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(h / 8)}" text-anchor="middle" fill="hsl(${hue} 40% 25%)">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Offline stand-ins so the picker can be clicked through without the GIF library key. */
export function mockGifs(options: GifOptions = {}): Promise<GifPage> {
  return mockRead(() => {
    const q = (options.q ?? "").trim().toLowerCase();
    const all: GifResult[] = TITLES.map((title, i) => ({
      id: `mock-gif-${i}`,
      title,
      url: swatch(title, HUES[i % HUES.length]!, 320, 200 + (i % 3) * 40),
      previewUrl: swatch(title, HUES[i % HUES.length]!, 160, 100 + (i % 3) * 20),
      width: 320,
      height: 200 + (i % 3) * 40,
    })).filter((g) => !q || g.title.toLowerCase().includes(q));
    return { items: all, nextOffset: null };
  });
}
