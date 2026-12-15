import type { AiImproveResult, AiStatus } from "@big-brain/types";
import { aiImproveInput } from "@big-brain/validation";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { HttpError, rateLimited } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { improveText, modelList } from "./improve";

/** The writing helper: fix grammar or polish a draft. Signed-in people only, limited per person. */
export const routes = new Hono<AppEnv>();

const WINDOW_MS = 60 * 60 * 1000;
const PER_HOUR = 40;

routes.get("/v1/ai", (c) => {
  requireViewer(c);
  const status: AiStatus = { configured: Boolean(c.env.OPENROUTER_API_KEY) };
  return c.json(status);
});

routes.post("/v1/ai/improve", async (c) => {
  const viewer = requireViewer(c);
  const input = await parseBody(c, aiImproveInput);
  const key = c.env.OPENROUTER_API_KEY;
  if (!key) throw new HttpError("server_error", "The writing helper is not set up yet. Ask an admin to add the AI key.", 503, { notConfigured: true });

  // Count this try before the call, so failed calls also use up the allowance.
  const db = c.var.db;
  const now = Date.now();
  const id = `ai:${viewer.id}`;
  const row = await db.select().from(schema.loginThrottle).where(eq(schema.loginThrottle.key, id)).get();
  const fresh = !row || now - row.windowStartedAt > WINDOW_MS;
  const used = fresh ? 1 : row.failedCount + 1;
  if (used > PER_HOUR) {
    const until = (row?.windowStartedAt ?? now) + WINDOW_MS;
    rateLimited("You have used the writing helper a lot this hour. Try again later.", { retryAfterSeconds: Math.max(1, Math.ceil((until - now) / 1000)) });
  }
  const started = fresh ? now : row.windowStartedAt;
  await db
    .insert(schema.loginThrottle)
    .values({ key: id, failedCount: used, windowStartedAt: started, lockedUntil: null })
    .onConflictDoUpdate({ target: schema.loginThrottle.key, set: { failedCount: used, windowStartedAt: started } });

  const out = await improveText(key, modelList(c.env), input.text, input.mode);
  if (!out) throw new HttpError("server_error", "The writing helper is busy right now. Try again in a moment.", 502);
  const result: AiImproveResult = out;
  return c.json(result);
});
