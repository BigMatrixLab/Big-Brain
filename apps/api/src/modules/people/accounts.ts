import { schema } from "@big-brain/db";
import type { Entity, EntityId, PeopleQuery, PersonAccount } from "@big-brain/types";
import { peopleQueryParams, setEntitiesBody, setRoleBody } from "@big-brain/validation";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { conflict } from "../../common/errors";
import { kickDispatcher, notifyItems, outboxEmail } from "../../common/notify";
import { DELETED_MARK, DELETED_NAME, apiOrigin } from "../../common/people";
import { endAllSessions, requireLevel, requireViewer } from "../../common/session";
import { parseQuery } from "../../common/validate";
import { leaveChannelsItem } from "../chat/service";
import { hashPassword } from "../../lib/password";
import { randomBytes } from "../../lib/crypto";
import {
  LEVEL_WORD,
  auditPerson,
  bad,
  entityWords,
  findPerson,
  guardLastSuperadmin,
  loadAccount,
  loadAccounts,
  loadAccountRows,
  orderedEntities,
  parseFieldBody,
  sessionCounts,
} from "./service";

// The people directory and Superadmin account work (docs/07-api, "Accounts & Security" and "Roles & People").

export const routes = new Hono<AppEnv>();

const LEVEL_RANK = { member: 0, admin: 1, superadmin: 2 } as const;
const TEMP_PASSWORD_TTL_MS = 24 * 60 * 60 * 1000;
const TEMP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

function temporaryPassword(): string {
  return Array.from(randomBytes(14), (b) => TEMP_ALPHABET[b % TEMP_ALPHABET.length]).join("");
}

// ----- Directory: every signed-in person -----

routes.get("/v1/people", async (c) => {
  requireViewer(c);
  const rows = await loadAccountRows(c.var.db, apiOrigin(c));
  return c.json(rows.map((r) => r.person).sort((a, b) => a.name.localeCompare(b.name)));
});

routes.get("/v1/people/:id", async (c) => {
  requireViewer(c);
  return c.json((await findPerson(c.var.db, apiOrigin(c), c.req.param("id"))).person);
});

routes.get("/v1/entities", async (c) => {
  requireViewer(c);
  const rows = await c.var.db.select().from(schema.entities).all();
  return c.json<Entity[]>(rows.map((e) => ({ id: e.id as EntityId, name: e.name, legalName: e.legalName })).sort((a, b) => a.name.localeCompare(b.name)));
});

// ----- Accounts: Admins read, Superadmins change -----

function matches(p: PersonAccount, query: PeopleQuery): boolean {
  const q = query.q?.trim().toLowerCase();
  if (q && ![p.name, p.email, p.title ?? "", p.role.name].some((v) => v.toLowerCase().includes(q))) return false;
  if (query.roleId && p.role.id !== query.roleId) return false;
  if (query.level && p.level !== query.level) return false;
  if (query.entityId && !p.entityIds.includes(query.entityId)) return false;
  if (query.status && p.status !== query.status) return false;
  return true;
}

routes.get("/v1/users", async (c) => {
  requireLevel(c, "admin", "Only Admins and Superadmins can see the people list.");
  const query = parseQuery(c, peopleQueryParams);
  const accounts = await loadAccounts(c.var.db, apiOrigin(c));
  return c.json(accounts.filter((p) => matches(p, query)).sort((a, b) => a.name.localeCompare(b.name)));
});

routes.get("/v1/users/:id", async (c) => {
  requireLevel(c, "admin", "Only Admins and Superadmins can open people's accounts.");
  return c.json(await loadAccount(c.var.db, apiOrigin(c), c.req.param("id")));
});

routes.patch("/v1/users/:id/role", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can change roles and permission levels.");
  const db = c.var.db;
  const input = await parseFieldBody(c, setRoleBody);
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  const items: BatchItem<"sqlite">[] = [];
  const set: Partial<typeof schema.users.$inferInsert> = {};
  let roleName = "";

  if (input.roleId !== undefined && input.roleId !== target.roleId) {
    const [before, role] = await Promise.all([
      db.select({ name: schema.roles.name }).from(schema.roles).where(eq(schema.roles.id, target.roleId)).get(),
      db.select().from(schema.roles).where(eq(schema.roles.id, input.roleId)).get(),
    ]);
    if (!role) bad("roleId", "Choose a role from the list.");
    set.roleId = role.id;
    roleName = role.name;
    items.push(auditPerson(db, c, viewer, "person.role_changed", target, `${before?.name ?? "No role"} to ${role.name}`));
  }
  if (input.level !== undefined && input.level !== target.permissionLevel) {
    if (input.level !== "superadmin") await guardLastSuperadmin(db, target);
    set.permissionLevel = input.level;
    const note = input.level !== "member" && !target.twoFactorEnabled ? ". 2FA required at next sign-in" : "";
    items.push(auditPerson(db, c, viewer, "person.level_changed", target, `${LEVEL_WORD[target.permissionLevel]} to ${LEVEL_WORD[input.level]}${note}`));
  }
  if (items.length > 0) {
    // The person is told in the same batch as the audit row (kind role_changed, no email).
    const notices: BatchItem<"sqlite">[] = [];
    if (set.roleId !== undefined) {
      const title = `${viewer.name} changed your role to ${roleName}`;
      notices.push(...(await notifyItems(db, c.env, { recipientIds: [target.id], kind: "role_changed", title, link: "/settings/", actorId: viewer.id, push: true })));
    }
    if (set.permissionLevel !== undefined) {
      const raised = LEVEL_RANK[set.permissionLevel] > LEVEL_RANK[target.permissionLevel];
      const title = `${viewer.name} ${raised ? "gave you" : "changed you to"} ${LEVEL_WORD[set.permissionLevel]} permission`;
      notices.push(...(await notifyItems(db, c.env, { recipientIds: [target.id], kind: "role_changed", title, link: "/settings/", actorId: viewer.id, push: true })));
    }
    await db.batch([db.update(schema.users).set({ ...set, updatedAt: Date.now() }).where(eq(schema.users.id, target.id)), ...items, ...notices]);
    kickDispatcher(c.env, c.executionCtx);
  }
  return c.json(await loadAccount(db, apiOrigin(c), target.id));
});

routes.patch("/v1/users/:id/entities", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can change which entities someone belongs to.");
  const db = c.var.db;
  const input = await parseFieldBody(c, setEntitiesBody);
  const row = await findPerson(db, apiOrigin(c), c.req.param("id"));
  const next = orderedEntities(input.entityIds);
  if (next.join() !== row.entityIds.join()) {
    const now = Date.now();
    await db.batch([
      db.delete(schema.userEntities).where(eq(schema.userEntities.userId, row.user.id)),
      ...next.map((entityId) => db.insert(schema.userEntities).values({ userId: row.user.id, entityId, addedBy: viewer.id, addedAt: now })),
      auditPerson(db, c, viewer, "person.entities_changed", row.user, `${entityWords(row.entityIds)} to ${entityWords(next)}`),
    ]);
  }
  return c.json(await loadAccount(db, apiOrigin(c), row.user.id));
});

routes.post("/v1/users/:id/reset-password", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can reset passwords.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (target.status === "invited") conflict(`${target.name} has not finished setup yet. Resend the invite instead.`);
  if (target.status === "deactivated") conflict(`${target.name}'s account is deactivated. Reactivate it first.`);
  const password = temporaryPassword();
  const now = Date.now();
  const expiresAt = now + TEMP_PASSWORD_TTL_MS;
  await db.batch([
    db
      .update(schema.users)
      .set({
        passwordHash: await hashPassword(password, c.env.PASSWORD_PEPPER, Number(c.env.PBKDF2_ITERATIONS ?? 20000)),
        mustChangePassword: true,
        tempPasswordExpiresAt: expiresAt,
        updatedAt: now,
      })
      .where(eq(schema.users.id, target.id)),
    // Old sessions end (except the Superadmin's own), and any open "ask for a reset" request is answered.
    endAllSessions(db, target.id, target.id === viewer.id ? (c.var.session?.id ?? undefined) : undefined),
    db
      .update(schema.passwordResetRequests)
      .set({ status: "issued", handledBy: viewer.id, tempExpiresAt: expiresAt })
      .where(and(eq(schema.passwordResetRequests.userId, target.id), eq(schema.passwordResetRequests.status, "requested"))),
    outboxEmail(
      db,
      target.email,
      "Your temporary Big-Matrix Ops password",
      `Hi ${target.name},\n\nA Superadmin reset your Big-Matrix Ops password. Sign in with this temporary password, then choose your own:\n\n${password}\n\nIt works once and expires in 24 hours. If you did not expect this, tell a Superadmin.\n`,
      now,
    ),
    auditPerson(db, c, viewer, "person.password_reset", target, "Temporary password emailed. Works once, expires in 24 hours"),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json({ emailedTo: target.email });
});

routes.post("/v1/users/:id/reset-2fa", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can reset 2FA.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (!target.twoFactorEnabled) conflict(`${target.name} does not have 2FA turned on, so there is nothing to reset.`);
  const note = target.permissionLevel === "member" ? "2FA cleared" : "2FA cleared. Must set it up again at next sign-in";
  await db.batch([
    db.update(schema.users).set({ twoFactorEnabled: false, twoFactorEmailEnabled: false, updatedAt: Date.now() }).where(eq(schema.users.id, target.id)),
    db.delete(schema.twoFactor).where(eq(schema.twoFactor.userId, target.id)),
    auditPerson(db, c, viewer, "person.two_factor_reset", target, note),
  ]);
  return c.json(await loadAccount(db, apiOrigin(c), target.id));
});

/** For a lost or stolen device. The person can add new ones with their password; a Superadmin can never add one for them. */
routes.delete("/v1/users/:id/passkeys", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can remove someone's passkeys.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  const live = and(eq(schema.passkeys.userId, target.id), isNull(schema.passkeys.removedAt));
  const n = (await db.select({ id: schema.passkeys.id }).from(schema.passkeys).where(live).all()).length;
  if (n === 0) conflict(`${target.name} has no passkeys.`);
  const now = Date.now();
  await db.batch([
    db.update(schema.passkeys).set({ removedAt: now, removedBy: viewer.id }).where(live),
    outboxEmail(
      db,
      target.email,
      "Your Big-Matrix Ops passkeys were removed",
      `Hi ${target.name},\n\nA Superadmin removed the passkeys on your account. Sign in with your email and password. You can add new passkeys in Settings, Security.\n\nIf you did not expect this, ask a Superadmin.\n`,
      now,
    ),
    auditPerson(db, c, viewer, "person.passkeys_removed", target, `${n} ${n === 1 ? "passkey" : "passkeys"} removed`),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await loadAccount(db, apiOrigin(c), target.id));
});

routes.post("/v1/users/:id/deactivate", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can deactivate accounts.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (target.id === viewer.id) conflict("You cannot deactivate your own account. Ask another Superadmin.");
  if (target.status !== "deactivated") {
    await guardLastSuperadmin(db, target);
    const ended = (await sessionCounts(db, [target.id])).get(target.id) ?? 0;
    const now = Date.now();
    await db.batch([
      db.update(schema.users).set({ status: "deactivated", deactivatedAt: now, deactivatedBy: viewer.id, updatedAt: now }).where(eq(schema.users.id, target.id)),
      endAllSessions(db, target.id),
      auditPerson(db, c, viewer, "person.deactivated", target, ended > 0 ? `Signed out of ${ended} ${ended === 1 ? "session" : "sessions"}` : "No active sessions"),
    ]);
  }
  return c.json(await loadAccount(db, apiOrigin(c), target.id));
});

routes.post("/v1/users/:id/reactivate", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can reactivate accounts.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (target.status === "deactivated") {
    // Someone who never set a password goes back to Invited, so their invite can be used again.
    const status = target.passwordHash ? "active" : "invited";
    await db.batch([
      db.update(schema.users).set({ status, deactivatedAt: null, deactivatedBy: null, updatedAt: Date.now() }).where(eq(schema.users.id, target.id)),
      auditPerson(db, c, viewer, "person.reactivated", target, status === "active" ? "Can sign in again" : "Invite can be used again"),
    ]);
  }
  return c.json(await loadAccount(db, apiOrigin(c), target.id));
});

/**
 * Deletes a person. The row is kept as a tombstone so everything that points at them (cards, expenses, Log Book weeks,
 * chat, audit lines) keeps working, but their name, email, phone, title, photo, password, passkeys and 2FA are wiped and every
 * read shows "Deleted user". They are signed out everywhere, leave every channel and drop out of every list.
 */
routes.delete("/v1/users/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can delete accounts.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (target.id === viewer.id) conflict("You cannot delete your own account. Ask another Superadmin.");
  await guardLastSuperadmin(db, target);
  const ended = (await sessionCounts(db, [target.id])).get(target.id) ?? 0;
  const now = Date.now();
  const id = target.id;
  const oldName = target.name;
  // Card history keeps sentences like "assigned Nadia Karim and Ayesha Rahman". Short names would hit other words, so they are left.
  const history = schema.cardHistory;
  const scrubNames = oldName.length >= 5 ? [db.update(history).set({ summary: sql`replace(${history.summary}, ${oldName}, ${DELETED_NAME})` }).where(sql`instr(${history.summary}, ${oldName}) > 0`)] : [];
  await db.batch([
    db
      .update(schema.users)
      .set({
        name: DELETED_NAME,
        email: `deleted-${id}@deleted.invalid`,
        title: null,
        phone: null,
        avatarFileId: null,
        permissionLevel: "member",
        status: "deactivated",
        passwordHash: null,
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
        twoFactorEnabled: false,
        twoFactorEmailEnabled: false,
        deactivatedAt: now,
        deactivatedBy: DELETED_MARK,
        deactivateOn: null,
        deactivateScheduledBy: null,
        updatedAt: now,
      })
      .where(eq(schema.users.id, id)),
    ...scrubNames,
    endAllSessions(db, id),
    leaveChannelsItem(db, id, now),
    db.delete(schema.userEntities).where(eq(schema.userEntities.userId, id)),
    db.delete(schema.twoFactor).where(eq(schema.twoFactor.userId, id)),
    db.delete(schema.passkeys).where(eq(schema.passkeys.userId, id)),
    db.delete(schema.invites).where(eq(schema.invites.userId, id)),
    db.delete(schema.passwordResetTokens).where(eq(schema.passwordResetTokens.userId, id)),
    db.delete(schema.passwordResetRequests).where(eq(schema.passwordResetRequests.userId, id)),
    db.delete(schema.knownDevices).where(eq(schema.knownDevices.userId, id)),
    db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, id)),
    db.delete(schema.notificationPreferences).where(eq(schema.notificationPreferences.userId, id)),
    db.delete(schema.notificationSettings).where(eq(schema.notificationSettings.userId, id)),
    db.delete(schema.notifications).where(eq(schema.notifications.userId, id)),
    auditPerson(db, c, viewer, "person.deleted", { id, name: DELETED_NAME }, `Account deleted. Their records now show as ${DELETED_NAME}. Signed out of ${ended} ${ended === 1 ? "session" : "sessions"}`),
  ]);
  return c.body(null, 204);
});