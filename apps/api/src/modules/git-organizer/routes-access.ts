import { schema, type Db } from "@big-brain/db";
import { canUseGitOrganizer } from "@big-brain/shared";
import type { GitOrganizerAccess } from "@big-brain/types";
import { gitOrganizerAccessInput } from "@big-brain/validation";
import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { notFound } from "../../common/errors";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { requireAccessManager } from "./access";

// Who uses the Git Organizer (access.ts). Superadmins choose, for every level; every change is audited.
export const routes = new Hono<AppEnv>();

const u = schema.users;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/** Every active person but the viewer, who cannot take their own access away (someone must be left to give it back). */
async function others(db: Db, viewerId: string) {
  const rows = await db.select({ id: u.id, name: u.name, level: u.permissionLevel, access: u.gitOrganizerAccess }).from(u).where(eq(u.status, "active")).all();
  return rows.filter((p) => p.id !== viewerId).map((p) => ({ ...p, has: canUseGitOrganizer(p.level, p.access) }));
}

async function accessView(db: Db, origin: string, viewerId: string): Promise<GitOrganizerAccess> {
  const rows = await others(db, viewerId);
  const refs = await loadPersonRefs(db, origin, rows.map((p) => p.id));
  const list = (some: typeof rows) => some.map((p) => refOrPlaceholder(refs, p.id)).sort(byName);
  return { people: list(rows.filter((p) => p.has)), candidates: list(rows) };
}

routes.get("/v1/git-organizer/access", async (c) => {
  const viewer = requireAccessManager(c);
  return c.json(await accessView(c.var.db, apiOrigin(c), viewer.id));
});

/** Replaces the list. People added can use it at once; people left out lose it at once, whatever their level. */
routes.put("/v1/git-organizer/access", async (c) => {
  const viewer = requireAccessManager(c);
  const db = c.var.db;
  const wanted = new Set((await parseBody(c, gitOrganizerAccessInput)).userIds);
  wanted.delete(viewer.id);
  const rows = await others(db, viewer.id);
  const known = new Set(rows.map((p) => p.id));
  if ([...wanted].some((id) => !known.has(id))) notFound("That person");
  const add = rows.filter((p) => wanted.has(p.id) && !p.has);
  const remove = rows.filter((p) => !wanted.has(p.id) && p.has);
  if (add.length || remove.length) {
    const now = Date.now();
    const said = [
      ...(add.length ? [`Gave the Git Organizer to ${add.map((p) => p.name).join(", ")}`] : []),
      ...(remove.length ? [`Took the Git Organizer from ${remove.map((p) => p.name).join(", ")}`] : []),
    ].join(". ");
    const among = (some: typeof rows) => sql`${u.id} IN (SELECT value FROM json_each(${JSON.stringify(some.map((p) => p.id))}))`;
    // A choice that matches the level's default is stored as no choice, so a later level change behaves as expected.
    const items: BatchItem<"sqlite">[] = [
      ...(add.length ? [db.update(u).set({ gitOrganizerAccess: sql`CASE ${u.permissionLevel} WHEN 'member' THEN 1 END`, updatedAt: now }).where(among(add))] : []),
      ...(remove.length ? [db.update(u).set({ gitOrganizerAccess: sql`CASE ${u.permissionLevel} WHEN 'member' THEN NULL ELSE 0 END`, updatedAt: now }).where(among(remove))] : []),
      auditInsert(db, c, {
        actorId: viewer.id,
        action: "git_organizer.access_changed",
        target: { type: "git_organizer", id: "git_organizer", label: "Git Organizer" },
        details: said,
        metadata: { added: add.map((p) => p.id), removed: remove.map((p) => p.id) },
      }),
    ];
    await db.batch(items as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  return c.json(await accessView(db, apiOrigin(c), viewer.id));
});
