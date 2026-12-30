import type { GifKey } from "@big-brain/types";
import { Hono } from "hono";
import { HttpError } from "../../common/errors";
import type { AppEnv } from "../../env";
import { requireViewer } from "../../common/session";

/**
 * The GIF library (KLIPY). KLIPY's terms ask each person's browser to call it directly, not through our server
 * (decision 0025), so this only hands the app key to people who are signed in. The key can do nothing but read GIFs.
 */
export const gifRoutes = new Hono<AppEnv>();

gifRoutes.get("/v1/chat/gifs/key", (c) => {
  requireViewer(c);
  const key = c.env.KLIPY_API_KEY;
  if (!key) throw new HttpError("server_error", "GIFs are not set up yet. Ask an admin to add the GIF library key.", 503, { notConfigured: true });
  c.header("cache-control", "no-store");
  return c.json({ key } satisfies GifKey);
});
