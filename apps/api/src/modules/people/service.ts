import { schema, type Db } from "@big-brain/db";
import type { AuditAction, EntityId, Level, Person, PersonAccount } from "@big-brain/types";
import { and, count, eq, gt, inArray, isNull, notInArray, or } from "drizzle-orm";
import type { Context } from "hono";
import type { z } from "zod";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { HttpError, conflict, fromZod, invalid, notFound } from "../../common/errors";
import { DELETED_MARK, toPerson } from "../../common/people";
import type { Viewer } from "../../common/session";

// Shared pieces of the people module: loading accounts, field errors and audit lines.

export type UserRow = typeof schema.users.$inferSelect;
export type RoleRow = typeof schema.roles.$inferSelect;

/** Stored in `deactivated_by` when an invite is withdrawn: there is no soft-delete column on users. */
export const REVOKED_MARK = "invite_revoked";

export { DELETED_MARK };

export const LEVEL_WORD: Record<Level, string> = { member: "Member", admin: "Admin", superadmin: "Superadmin" };
export const ENTITY_NAME: Record<string, string> = { solutions: "Company", lab: "Lab" };

export function entityWords(ids: readonly string[]): string {
  const names = ids.map((id) => ENTITY_NAME[id] ?? id);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : (names[0] ?? "No entity");
}

/** invalid_input pointing at one form field, as the web forms read it (`details.field`). */
export function bad(field: string, message: string): never {
  return invalid(message, { field, [field]: message });
}

/** Like parseBody, but the first problem also names its field in `details.field`. */
export async function parseFieldBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    invalid("The request body must be JSON.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const e = fromZod(result.error);
    const first = Object.keys(e.details)[0] ?? "_";
    throw new HttpError("invalid_input", e.message, 400, { ...e.details, field: first.split(".")[0] });
  }
  return result.data;
}

export interface AccountRow {
  user: UserRow;
  role: RoleRow;
  entityIds: string[];
  person: Person;
}

/** Everyone except withdrawn invites (people who never existed as far as the app is concerned) and deleted people. */
export const visibleUsers = or(isNull(schema.users.deactivatedBy), notInArray(schema.users.deactivatedBy, [REVOKED_MARK, DELETED_MARK]));

export async function loadAccountRows(db: Db, origin: string, ids?: readonly string[]): Promise<AccountRow[]> {
  if (ids && ids.length === 0) return [];
  const where = ids ? and(visibleUsers, inArray(schema.users.id, [...ids])) : visibleUsers;
  const rows = await db
    .select({ u: schema.users, r: schema.roles })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(where)
    .all();
  const entityRows = ids
    ? await db.select().from(schema.userEntities).where(inArray(schema.userEntities.userId, [...ids])).all()
    : await db.select().from(schema.userEntities).all();
  const byUser = new Map<string, string[]>();
  for (const e of entityRows) byUser.set(e.userId, [...(byUser.get(e.userId) ?? []), e.entityId]);
  return rows.map(({ u, r }) => {
    const entityIds = (byUser.get(u.id) ?? []).sort();
    return { user: u, role: r, entityIds, person: toPerson(origin, u, r, entityIds) };
  });
}

export async function findPerson(db: Db, origin: string, id: string, what = "That person"): Promise<AccountRow> {
  const [row] = await loadAccountRows(db, origin, [id]);
  if (!row) notFound(what);
  return row;
}

export async function sessionCounts(db: Db, ids?: readonly string[]): Promise<Map<string, number>> {
  const live = and(eq(schema.sessions.stage, "active"), gt(schema.sessions.expiresAt, Date.now()));
  const rows = await db
    .select({ userId: schema.sessions.userId, n: count() })
    .from(schema.sessions)
    .where(ids ? and(live, inArray(schema.sessions.userId, [...ids])) : live)
    .groupBy(schema.sessions.userId)
    .all();
  return new Map(rows.map((r) => [r.userId, r.n]));
}

async function passkeyCounts(db: Db, ids?: readonly string[]): Promise<Map<string, number>> {
  const live = isNull(schema.passkeys.removedAt);
  const rows = await db
    .select({ userId: schema.passkeys.userId, n: count() })
    .from(schema.passkeys)
    .where(ids ? and(live, inArray(schema.passkeys.userId, [...ids])) : live)
    .groupBy(schema.passkeys.userId)
    .all();
  return new Map(rows.map((r) => [r.userId, r.n]));
}

export function toAccount(row: AccountRow, sessions: number, passkeys: number): PersonAccount {
  const { user } = row;
  const account: PersonAccount = {
    ...row.person,
    lastActiveAt: user.lastActiveAt ? new Date(user.lastActiveAt).toISOString() : null,
    sessionCount: sessions,
    passkeyCount: passkeys,
  };
  const invitedAt = user.invitedAt ?? (user.status === "invited" ? user.joinedAt : null);
  if (invitedAt) account.invitedAt = new Date(invitedAt).toISOString();
  if (user.deactivateOn && user.status !== "deactivated") account.deactivateOn = user.deactivateOn;
  if (user.status === "deactivated" && user.deactivatedAt) account.deactivatedAt = new Date(user.deactivatedAt).toISOString();
  return account;
}

export async function loadAccounts(db: Db, origin: string, ids?: readonly string[]): Promise<PersonAccount[]> {
  const [rows, counts, passkeys] = await Promise.all([loadAccountRows(db, origin, ids), sessionCounts(db, ids), passkeyCounts(db, ids)]);
  return rows.map((row) => toAccount(row, counts.get(row.user.id) ?? 0, passkeys.get(row.user.id) ?? 0));
}

export async function loadAccount(db: Db, origin: string, id: string): Promise<PersonAccount> {
  const [account] = await loadAccounts(db, origin, [id]);
  if (!account) notFound("That person");
  return account;
}

export async function activeSuperadminCount(db: Db): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.users)
    .where(and(eq(schema.users.permissionLevel, "superadmin"), eq(schema.users.status, "active")));
  return row?.n ?? 0;
}

/** The last active Superadmin cannot lose that level or be deactivated (feature plan, Roles & Permissions). */
export async function guardLastSuperadmin(db: Db, target: UserRow): Promise<void> {
  if (target.permissionLevel === "superadmin" && target.status === "active" && (await activeSuperadminCount(db)) <= 1) {
    conflict(`${target.name} is the last Superadmin. Make someone else a Superadmin first, so Big-Matrix Ops is never locked.`);
  }
}

export function auditPerson(db: Db, c: Context<AppEnv>, viewer: Pick<Viewer, "id">, action: AuditAction, target: { id: string; name: string }, details: string) {
  return auditInsert(db, c, { actorId: viewer.id, action, target: { type: "person", id: target.id, label: target.name }, details });
}

export const ENTITY_IDS: EntityId[] = ["solutions", "lab"];

/** Entity ids in the app's fixed order, without repeats. */
export function orderedEntities(ids: readonly string[]): EntityId[] {
  return ENTITY_IDS.filter((id) => ids.includes(id));
}

export { searchPeople } from "./search";
