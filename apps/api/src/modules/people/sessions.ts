import { schema, type Db } from "@big-brain/db";
import type { AccountSession } from "@big-brain/types";
import { and, eq, gt, ne } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { conflict, forbidden, notFound } from "../../common/errors";
import { apiOrigin } from "../../common/people";
import { requireViewer } from "../../common/session";
import { auditPerson, findPerson } from "./service";
import { parseUserAgent, sessionWords } from "./ua";

// Sessions: your own list, signing one out, and Superadmin force logout (docs/07-api, "Accounts & Security").

export const routes = new Hono<AppEnv>();

const own = { allowMissingTwoFactor: true } as const;

function liveSessions(userId: string) {
  return and(eq(schema.sessions.userId, userId), eq(schema.sessions.stage, "active"), gt(schema.sessions.expiresAt, Date.now()));
}

async function listSessions(db: Db, personId: string, currentId: string | null): Promise<AccountSession[]> {
  const rows = await db.select().from(schema.sessions).where(liveSessions(personId)).all();
  return rows
    .map((s): AccountSession => {
      const agent = parseUserAgent(s.userAgent);
      return {
        id: s.id,
        personId: s.userId,
        device: agent.device,
        deviceName: agent.deviceName,
        browser: agent.browser,
        city: s.city ?? "Unknown",
        ip: s.ipAddress ?? "Unknown",
        signedInAt: new Date(s.createdAt).toISOString(),
        lastActiveAt: new Date(s.lastActiveAt).toISOString(),
        current: s.id === currentId,
      };
    })
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActiveAt.localeCompare(a.lastActiveAt));
}

routes.get("/v1/me/sessions", async (c) => {
  const viewer = requireViewer(c, own);
  return c.json(await listSessions(c.var.db, viewer.id, c.var.session?.id ?? null));
});

routes.post("/v1/me/sessions/revoke-others", async (c) => {
  const viewer = requireViewer(c, own);
  const db = c.var.db;
  const currentId = c.var.session?.id ?? "";
  const others = await db
    .select({ id: schema.sessions.id })
    .from(schema.sessions)
    .where(and(eq(schema.sessions.userId, viewer.id), ne(schema.sessions.id, currentId)))
    .all();
  if (others.length === 0) return c.json({ ended: 0 });
  const me = await findPerson(db, apiOrigin(c), viewer.id);
  await db.batch([
    db.delete(schema.sessions).where(and(eq(schema.sessions.userId, viewer.id), ne(schema.sessions.id, currentId))),
    auditPerson(db, c, viewer, "session.revoked_all", me.user, `Signed out of ${others.length} other ${others.length === 1 ? "session" : "sessions"}`),
  ]);
  return c.json({ ended: others.length });
});

routes.delete("/v1/sessions/:id", async (c) => {
  const viewer = requireViewer(c, own);
  const db = c.var.db;
  const session = await db.select().from(schema.sessions).where(eq(schema.sessions.id, c.req.param("id"))).get();
  if (!session) notFound("That session");
  if (session.userId !== viewer.id && viewer.level !== "superadmin") forbidden("Only Superadmins can sign out other people's sessions.");
  if (session.id === c.var.session?.id) conflict("This is the session you are using. Use Sign out in the account menu instead.");
  const owner = await findPerson(db, apiOrigin(c), session.userId);
  await db.batch([
    db.delete(schema.sessions).where(eq(schema.sessions.id, session.id)),
    auditPerson(db, c, viewer, "session.revoked", owner.user, `Signed out ${sessionWords(parseUserAgent(session.userAgent))}`),
  ]);
  return c.json({ ok: true });
});

routes.get("/v1/users/:id/sessions", async (c) => {
  const viewer = requireViewer(c);
  if (viewer.level !== "superadmin") forbidden("Only Superadmins can see other people's sessions.");
  const target = await findPerson(c.var.db, apiOrigin(c), c.req.param("id"));
  return c.json(await listSessions(c.var.db, target.user.id, target.user.id === viewer.id ? (c.var.session?.id ?? null) : null));
});

routes.post("/v1/users/:id/sessions/revoke", async (c) => {
  const viewer = requireViewer(c);
  if (viewer.level !== "superadmin") forbidden("Only Superadmins can sign people out.");
  const db = c.var.db;
  const target = await findPerson(db, apiOrigin(c), c.req.param("id"));
  if (target.user.id === viewer.id) conflict("To sign yourself out elsewhere, use Sign out of all other sessions in Settings.");
  const ended = (await db.select({ id: schema.sessions.id }).from(schema.sessions).where(liveSessions(target.user.id)).all()).length;
  await db.batch([
    db.delete(schema.sessions).where(eq(schema.sessions.userId, target.user.id)),
    auditPerson(db, c, viewer, "session.revoked_all", target.user, `Signed out of ${ended} ${ended === 1 ? "session" : "sessions"}`),
  ]);
  return c.json({ ended });
});
