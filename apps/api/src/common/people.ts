import { schema, type Db } from "@big-brain/db";
import type { EntityId, Person, PersonRef, Role } from "@big-brain/types";
import { eq, inArray } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../env";

/*
 * Person mapping shared by every module. Modules read people only through these
 * helpers (and the people module's services), never by building Person by hand.
 */

type UserRow = typeof schema.users.$inferSelect;
type RoleRow = typeof schema.roles.$inferSelect;

/** Origin of this API, for absolute URLs (avatars, file links) the web app can load from another port in development. */
export function apiOrigin(c: Context<AppEnv>): string {
  return new URL(c.req.url).origin;
}

export function avatarUrl(origin: string, user: Pick<UserRow, "id" | "avatarFileId">): string | undefined {
  return user.avatarFileId ? `${origin}/api/v1/people/${encodeURIComponent(user.id)}/avatar?v=${encodeURIComponent(user.avatarFileId)}` : undefined;
}

/**
 * A deleted person. Their row stays (so every record that points at them keeps working), with the personal details
 * wiped and `deactivated_by` set to this mark. Every read shows them as "Deleted user"; lists leave them out.
 */
export const DELETED_MARK = "user_deleted";
export const DELETED_NAME = "Deleted user";
export const DELETED_ROLE: Role = { id: "role_deleted", name: DELETED_NAME, color: "#6b7280", defaultLevel: "member" };

export function isDeletedUser(user: Pick<UserRow, "deactivatedBy">): boolean {
  return user.deactivatedBy === DELETED_MARK;
}

export function toRole(row: RoleRow): Role {
  return { id: row.id, name: row.name, color: row.colorHex, defaultLevel: row.defaultPermissionLevel };
}

export function toPerson(origin: string, user: UserRow, role: RoleRow, entityIds: string[]): Person {
  if (isDeletedUser(user)) {
    return {
      id: user.id,
      name: DELETED_NAME,
      email: "",
      role: DELETED_ROLE,
      level: "member",
      entityIds: [],
      status: user.status,
      logBookExempt: true,
      twoFactorEnabled: false,
      joinedAt: new Date(user.joinedAt).toISOString(),
    };
  }
  const person: Person = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: toRole(role),
    level: user.permissionLevel,
    entityIds: entityIds as EntityId[],
    status: user.status,
    logBookExempt: role.logbookExempt,
    twoFactorEnabled: user.twoFactorEnabled,
    joinedAt: new Date(user.joinedAt).toISOString(),
  };
  if (user.title) person.title = user.title;
  if (user.phone) person.phone = user.phone;
  if (user.fundTrackerAccess && user.permissionLevel !== "superadmin") person.fundTrackerAccess = true;
  if (user.gitOrganizerAccess !== null) person.gitOrganizerAccess = user.gitOrganizerAccess;
  if (user.status === "active" && user.setupCompletedAt === null) person.setupPending = true;
  const avatar = avatarUrl(origin, user);
  if (avatar) person.avatarUrl = avatar;
  return person;
}

export function toPersonRef(origin: string, user: UserRow, role: RoleRow): PersonRef {
  if (isDeletedUser(user)) return { id: user.id, name: DELETED_NAME, role: DELETED_ROLE };
  const ref: PersonRef = { id: user.id, name: user.name, role: toRole(role) };
  const avatar = avatarUrl(origin, user);
  if (avatar) ref.avatarUrl = avatar;
  return ref;
}

/** Full Person records by id (one query for users and roles, one for entities). Missing ids are skipped. */
export async function loadPeople(db: Db, origin: string, ids?: readonly string[]): Promise<Map<string, Person>> {
  const unique = ids ? [...new Set(ids)] : undefined;
  if (unique && unique.length === 0) return new Map();
  const base = db.select({ u: schema.users, r: schema.roles }).from(schema.users).innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId));
  const rows = unique ? await base.where(inArray(schema.users.id, unique)).all() : await base.all();
  const entityRows = unique
    ? await db.select().from(schema.userEntities).where(inArray(schema.userEntities.userId, unique)).all()
    : await db.select().from(schema.userEntities).all();
  const byUser = new Map<string, string[]>();
  for (const e of entityRows) byUser.set(e.userId, [...(byUser.get(e.userId) ?? []), e.entityId]);
  const out = new Map<string, Person>();
  for (const { u, r } of rows) out.set(u.id, toPerson(origin, u, r, (byUser.get(u.id) ?? []).sort()));
  return out;
}

/** PersonRefs by id, in one query. Unknown ids map to a "Deleted user" placeholder so old records still render. */
export async function loadPersonRefs(db: Db, origin: string, ids: readonly string[]): Promise<Map<string, PersonRef>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const out = new Map<string, PersonRef>();
  if (unique.length === 0) return out;
  const rows = await db
    .select({ u: schema.users, r: schema.roles })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(inArray(schema.users.id, unique))
    .all();
  for (const { u, r } of rows) out.set(u.id, toPersonRef(origin, u, r));
  return out;
}

export function refOrPlaceholder(refs: Map<string, PersonRef>, id: string): PersonRef {
  return refs.get(id) ?? { id, name: DELETED_NAME, role: DELETED_ROLE };
}
