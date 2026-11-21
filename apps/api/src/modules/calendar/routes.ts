import { schema } from "@big-brain/db";
import type { CalendarLink } from "@big-brain/types";
import { calendarSettingsBody, googleCallbackQuery } from "@big-brain/validation";
import { eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { isDev, type AppEnv } from "../../env";
import { encryptString, randomToken, sha256Hex } from "../../lib/crypto";
import { feedRoutes } from "./feed";
import { exchangeCode, GoogleAuthError } from "./google/client";
import { callbackUrl, finishGoogleSignIn, startGoogleSignIn } from "./google/oauth";
import { disconnectJob, queueCalendarSync } from "./service";
import { feedLink, googleConfigured, itemsOf, loadConnection, loadSettingsRow, publicOrigin, toSettings } from "./store";

// Calendar sync (docs/07-api, "Calendar"): Settings > Calendar, the calendar link and Google sync.

export const routes = new Hono<AppEnv>();
routes.route("/", feedRoutes);

const origin = (c: Context<AppEnv>) => publicOrigin(c.env, new URL(c.req.url).origin);

async function settingsOf(c: Context<AppEnv>, userId: string) {
  const db = c.var.db;
  return toSettings(c.env, await loadSettingsRow(db, userId), await loadConnection(db, userId));
}

routes.get("/v1/me/calendar", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await settingsOf(c, viewer.id));
});

routes.patch("/v1/me/calendar", async (c) => {
  const viewer = requireViewer(c);
  const body = await parseBody(c, calendarSettingsBody);
  const db = c.var.db;
  const next = { ...itemsOf(await loadSettingsRow(db, viewer.id)), ...body };
  const now = Date.now();
  await db
    .insert(schema.calendarSettings)
    .values({ userId: viewer.id, ...next, updatedAt: now })
    .onConflictDoUpdate({ target: schema.calendarSettings.userId, set: { ...next, updatedAt: now } });
  await queueCalendarSync(c, [viewer.id]);
  return c.json(await settingsOf(c, viewer.id));
});

/** Creates the calendar link, or replaces it (the old one stops working at once). The address is returned only here. */
routes.post("/v1/me/calendar/link", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const existing = await loadSettingsRow(db, viewer.id);
  const token = randomToken(32);
  const now = Date.now();
  const values = { feedTokenHash: await sha256Hex(token), feedCreatedAt: now, feedLastFetchedAt: null, updatedAt: now };
  const reset = Boolean(existing?.feedTokenHash);
  await db.batch([
    db
      .insert(schema.calendarSettings)
      .values({ userId: viewer.id, ...itemsOf(existing), ...values })
      .onConflictDoUpdate({ target: schema.calendarSettings.userId, set: values }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: reset ? "account.calendar_link_reset" : "account.calendar_link_created",
      target: { type: "person", id: viewer.id, label: viewer.name },
      details: reset ? "New calendar link; the old one stopped working" : "Created a calendar link",
    }),
  ]);
  const link: CalendarLink = feedLink(origin(c), token, now);
  return c.json(link, reset ? 200 : 201);
});

// ---------- Google Calendar (direct sync) ----------

function assertGoogle(c: Context<AppEnv>): void {
  if (!googleConfigured(c.env)) conflict("Google Calendar sync is not set up for this Big Brain yet. Ask an admin to set it up.");
}

routes.post("/v1/me/calendar/google/connect", async (c) => {
  const viewer = requireViewer(c);
  assertGoogle(c);
  if ((await loadConnection(c.var.db, viewer.id))?.status === "disconnecting") {
    conflict("Big Brain is still removing its events from your Google Calendar. Try again in a minute.");
  }
  return c.json({ url: await startGoogleSignIn(c, viewer.id, origin(c)) });
});

routes.post("/v1/me/calendar/google/disconnect", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const conn = await loadConnection(db, viewer.id);
  if (conn && (conn.status === "connected" || conn.status === "needs_reconnect")) {
    const now = Date.now();
    await db.batch([
      db.update(schema.calendarConnections).set({ status: "disconnecting", updatedAt: now }).where(eq(schema.calendarConnections.userId, viewer.id)),
      disconnectJob(db, viewer.id, now),
      auditInsert(db, c, {
        actorId: viewer.id,
        action: "account.google_calendar_disconnected",
        target: { type: "person", id: viewer.id, label: viewer.name },
        details: "Disconnected Google Calendar; Big Brain events are being removed",
      }),
    ]);
    kickDispatcher(c.env, c.executionCtx);
  }
  return c.json(await settingsOf(c, viewer.id));
});

/** Where the browser lands after Google: Settings > Calendar with the outcome. */
function backToSettings(c: Context<AppEnv>, outcome: "connected" | "cancelled" | "error"): Response {
  const web = isDev(c.env) && c.env.DEV_WEB_ORIGIN ? c.env.DEV_WEB_ORIGIN : origin(c);
  return c.redirect(`${web}/settings/?tab=calendar&google=${outcome}`, 302);
}

routes.get("/v1/calendar/google/callback", async (c) => {
  const viewer = c.var.session?.stage === "active" ? c.var.viewer : null;
  const query = googleCallbackQuery.safeParse(c.req.query());
  if (!viewer || !query.success || !googleConfigured(c.env)) return backToSettings(c, "error");
  if (query.data.error) return backToSettings(c, query.data.error === "access_denied" ? "cancelled" : "error");
  if (!query.data.code || !query.data.state) return backToSettings(c, "error");
  const verifier = await finishGoogleSignIn(c, query.data.state, viewer.id);
  if (!verifier) return backToSettings(c, "error");

  let refreshToken: string | null;
  try {
    refreshToken = (await exchangeCode(c.env, query.data.code, verifier, callbackUrl(origin(c)))).refreshToken;
  } catch (error) {
    if (error instanceof GoogleAuthError) return backToSettings(c, "error");
    console.error(`[calendar] Google sign-in failed: ${error instanceof Error ? error.message : "unknown"}`);
    return backToSettings(c, "error");
  }
  if (!refreshToken) return backToSettings(c, "error");

  const db = c.var.db;
  const now = Date.now();
  const values = {
    status: "connected" as const,
    googleEmail: null,
    refreshTokenEnc: await encryptString(c.env.CALENDAR_TOKEN_KEY ?? "", refreshToken),
    connectedAt: now,
    lastSyncedAt: null,
    lastError: null,
    disconnectedAt: null,
    updatedAt: now,
  };
  await db.batch([
    db.insert(schema.calendarConnections).values({ userId: viewer.id, provider: "google", ...values }).onConflictDoUpdate({ target: schema.calendarConnections.userId, set: values }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "account.google_calendar_connected",
      target: { type: "person", id: viewer.id, label: viewer.name },
      details: "Connected Google Calendar",
    }),
  ]);
  await queueCalendarSync(c, [viewer.id]);
  return backToSettings(c, "connected");
});
