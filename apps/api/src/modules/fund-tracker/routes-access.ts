import { schema } from "@big-brain/db";
import type { FundTrackerAccess } from "@big-brain/types";
import { fundTrackerAccessInput } from "@big-brain/validation";
import { and, eq, inArray, ne } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { invalid, notFound } from "../../common/errors";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import type { Db } from "@big-brain/db";

// Who uses the Fund tracker besides Superadmins (access.ts). Superadmins choose; every change is audited.
export const routes = new Hono<AppEnv>();

const MANAGE_ONLY = "Only Superadmins can choose who uses the Fund tracker.";
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

async function accessView(db: Db, origin: string): Promise<FundTrackerAccess> {
  const rows = await db
    .select({ id: schema.users.id, access: schema.users.fundTrackerAccess })
    .from(schema.users)
    .where(and(eq(schema.users.status, "active"), ne(schema.users.permissionLevel, "superadmin")))
    .all();
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.id));
  const candidates = rows.map((r) => refOrPlaceholder(refs, r.id)).sort(byName);
  const people = rows.filter((r) => r.access).map((r) => refOrPlaceholder(refs, r.id)).sort(byName);
  return { people, candidates };
}

routes.get("/v1/fund-tracker/access", async (c) => {
  requireLevel(c, "superadmin", MANAGE_ONLY);
  return c.json(await accessView(c.var.db, apiOrigin(c)));
});

/** Replaces the list. People added can use the Fund tracker at once; people removed lose it at once. */
routes.put("/v1/fund-tracker/access", async (c) => {
  const viewer = requireLevel(c, "superadmin", MANAGE_ONLY);
  const db = c.var.db;
  const { userIds } = await parseBody(c, fundTrackerAccessInput);
  const wanted = [...new Set(userIds)];
  const found = wanted.length
    ? await db
        .select({ id: schema.users.id, name: schema.users.name, status: schema.users.status, level: schema.users.permissionLevel })
        .from(schema.users)
        .where(inArray(schema.users.id, wanted))
        .all()
    : [];
  for (const id of wanted) {
    const person = found.find((p) => p.id === id);
    if (!person || person.status !== "active") notFound("That person");
    if (person.level === "superadmin") invalid(`${person.name} is a Superadmin and always has the Fund tracker.`, { userIds: id });
  }
  const current = await db
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(eq(schema.users.fundTrackerAccess, true))
    .all();
  const had = new Set(current.map((r) => r.id));
  const add = found.filter((p) => !had.has(p.id));
  const remove = current.filter((r) => !wanted.includes(r.id));
  if (add.length || remove.length) {
    const now = Date.now();
    const said = [
      ...(add.length ? [`Gave the Fund tracker to ${add.map((p) => p.name).join(", ")}`] : []),
      ...(remove.length ? [`Took the Fund tracker from ${remove.map((p) => p.name).join(", ")}`] : []),
    ].join(". ");
    const items: BatchItem<"sqlite">[] = [
      ...(add.length ? [db.update(schema.users).set({ fundTrackerAccess: true, updatedAt: now }).where(inArray(schema.users.id, add.map((p) => p.id)))] : []),
      ...(remove.length ? [db.update(schema.users).set({ fundTrackerAccess: false, updatedAt: now }).where(inArray(schema.users.id, remove.map((p) => p.id)))] : []),
      auditInsert(db, c, {
        actorId: viewer.id,
        action: "finance.fund_tracker_access_changed",
        target: { type: "fund_tracker", id: "fund_tracker", label: "Fund tracker" },
        details: said,
        metadata: { added: add.map((p) => p.id), removed: remove.map((p) => p.id) },
      }),
    ];
    await db.batch(items as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  return c.json(await accessView(db, apiOrigin(c)));
});
