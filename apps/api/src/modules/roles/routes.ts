import { schema, type Db } from "@big-brain/db";
import type { RoleSummary } from "@big-brain/types";
import { roleBody } from "@big-brain/validation";
import { and, count, eq, max, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { conflict, notFound } from "../../common/errors";
import { toRole } from "../../common/people";
import { requireLevel, requireViewer } from "../../common/session";
import { newId } from "../../lib/ids";
import { LEVEL_WORD, parseFieldBody } from "../people/service";

// Roles (docs/07-api, "Roles & People"). Everyone reads them; Superadmins create and edit.
export const routes = new Hono<AppEnv>();

type RoleRow = typeof schema.roles.$inferSelect;

async function summaries(db: Db): Promise<RoleSummary[]> {
  const [roles, counts] = await Promise.all([
    db.select().from(schema.roles).all(),
    db
      .select({ roleId: schema.users.roleId, n: count() })
      .from(schema.users)
      .where(ne(schema.users.status, "deactivated"))
      .groupBy(schema.users.roleId)
      .all(),
  ]);
  const byRole = new Map(counts.map((r) => [r.roleId, r.n]));
  return roles.sort((a, b) => a.sortOrder - b.sortOrder).map((r) => ({ ...toRole(r), peopleCount: byRole.get(r.id) ?? 0 }));
}

async function summaryOf(db: Db, id: string): Promise<RoleSummary> {
  return (await summaries(db)).find((r) => r.id === id) ?? notFound("That role");
}

async function nameTaken(db: Db, name: string, ignoreId?: string): Promise<boolean> {
  const row = await db
    .select({ id: schema.roles.id })
    .from(schema.roles)
    .where(and(sql`lower(${schema.roles.name}) = ${name.toLowerCase()}`, ignoreId ? ne(schema.roles.id, ignoreId) : undefined))
    .get();
  return row !== undefined;
}

routes.get("/v1/roles", async (c) => {
  requireViewer(c);
  return c.json(await summaries(c.var.db));
});

routes.post("/v1/roles", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can create roles.");
  const db = c.var.db;
  const input = await parseFieldBody(c, roleBody);
  if (await nameTaken(db, input.name)) conflict(`There is already a role called ${input.name}. Choose another name.`);
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const slugTaken = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.id, `role_${slug}`)).get();
  const now = Date.now();
  const [top] = await db.select({ top: max(schema.roles.sortOrder) }).from(schema.roles);
  const id = slug && !slugTaken ? `role_${slug}` : newId("role", now);
  await db.batch([
    db.insert(schema.roles).values({
      id,
      name: input.name,
      colorHex: input.color.toLowerCase(),
      defaultPermissionLevel: input.defaultLevel,
      isSuperadminRole: false,
      logbookExempt: false,
      sortOrder: (top?.top ?? 0) + 1,
      createdAt: now,
      updatedAt: now,
      createdBy: viewer.id,
    }),
    auditInsert(db, c, { actorId: viewer.id, action: "role.created", target: { type: "role", id, label: input.name }, details: `Default level ${LEVEL_WORD[input.defaultLevel]}` }),
  ]);
  return c.json(await summaryOf(db, id));
});

routes.patch("/v1/roles/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can change roles.");
  const db = c.var.db;
  const input = await parseFieldBody(c, roleBody);
  const role: RoleRow = (await db.select().from(schema.roles).where(eq(schema.roles.id, c.req.param("id"))).get()) ?? notFound("That role");
  if (await nameTaken(db, input.name, role.id)) conflict(`There is already a role called ${input.name}. Choose another name.`);
  const color = input.color.toLowerCase();
  const changes: string[] = [];
  if (input.name !== role.name) changes.push(`Renamed from ${role.name}`);
  if (color !== role.colorHex.toLowerCase()) changes.push("Colour changed");
  if (input.defaultLevel !== role.defaultPermissionLevel) {
    changes.push(`Default level ${LEVEL_WORD[role.defaultPermissionLevel]} to ${LEVEL_WORD[input.defaultLevel]}`);
  }
  if (changes.length > 0) {
    await db.batch([
      db.update(schema.roles).set({ name: input.name, colorHex: color, defaultPermissionLevel: input.defaultLevel, updatedAt: Date.now() }).where(eq(schema.roles.id, role.id)),
      auditInsert(db, c, { actorId: viewer.id, action: "role.updated", target: { type: "role", id: role.id, label: input.name }, details: changes.join(". ") }),
    ]);
  }
  return c.json(await summaryOf(db, role.id));
});
