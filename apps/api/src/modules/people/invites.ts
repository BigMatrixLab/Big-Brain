import { schema } from "@big-brain/db";
import { inviteBody } from "@big-brain/validation";
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { conflict } from "../../common/errors";
import { activityItems } from "../../common/activity";
import { kickDispatcher, outboxEmail } from "../../common/notify";
import { apiOrigin } from "../../common/people";
import { requireLevel } from "../../common/session";
import { randomToken, sha256Hex } from "../../lib/crypto";
import { newId } from "../../lib/ids";
import { appLink } from "../auth/helpers";
import { LEVEL_WORD, REVOKED_MARK, auditPerson, bad, entityWords, findPerson, loadAccount, orderedEntities, parseFieldBody, personLink } from "./service";

// Superadmin side of invites: send, resend, withdraw. The public side (check, accept) is in the auth module.
// The `:id` in these routes is the invited person's id, as the api-client sends it.

export const routes = new Hono<AppEnv>();

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function inviteEmail(name: string, link: string) {
  return {
    subject: "You are invited to Big-Matrix Ops",
    text: `Hi ${name},\n\nYou have been invited to Big-Matrix Ops, the Big-Matrix workspace. Open this link to choose a password and set up your profile. It works once and expires in 7 days:\n\n${link}\n\nIf you were not expecting this, ignore this email.\n`,
  };
}

routes.post("/v1/invites", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can invite people.");
  const db = c.var.db;
  const input = await parseFieldBody(c, inviteBody);
  const role = await db.select().from(schema.roles).where(eq(schema.roles.id, input.roleId)).get();
  if (!role) bad("roleId", "Choose a role from the list.");
  const entityIds = orderedEntities(input.entityIds);

  const existing = await db.select().from(schema.users).where(eq(schema.users.email, input.email)).get();
  // A withdrawn invite frees the email: the same row is invited again.
  const reuse = existing && existing.deactivatedBy === REVOKED_MARK ? existing : undefined;
  if (existing && !reuse) conflict(`${input.email} already has an account. Open it from the People list instead.`, { field: "email" });

  const now = Date.now();
  const userId = reuse?.id ?? newId("usr", now);
  const token = randomToken();
  const items: BatchItem<"sqlite">[] = [];
  if (reuse) {
    items.push(
      db
        .update(schema.users)
        .set({
          name: input.name,
          roleId: role.id,
          permissionLevel: input.level,
          status: "invited",
          invitedAt: now,
          deactivatedAt: null,
          deactivatedBy: null,
          updatedAt: now,
        })
        .where(eq(schema.users.id, userId)),
      db.delete(schema.userEntities).where(eq(schema.userEntities.userId, userId)),
    );
  } else {
    items.push(
      db.insert(schema.users).values({
        id: userId,
        email: input.email,
        name: input.name,
        roleId: role.id,
        permissionLevel: input.level,
        status: "invited",
        joinedAt: now,
        invitedAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: viewer.id,
      }),
    );
  }
  const mail = inviteEmail(input.name, appLink(c.env, "/invite/", token));
  items.push(
    ...entityIds.map((entityId) => db.insert(schema.userEntities).values({ userId, entityId, addedBy: viewer.id, addedAt: now })),
    db.insert(schema.invites).values({
      id: newId("inv", now),
      userId,
      email: input.email,
      name: input.name,
      roleId: role.id,
      permissionLevel: input.level,
      entityIds,
      tokenHash: await sha256Hex(token),
      expiresAt: now + INVITE_TTL_MS,
      invitedBy: viewer.id,
      createdAt: now,
    }),
    outboxEmail(db, input.email, mail.subject, mail.text, now),
    auditPerson(db, c, viewer, "person.invited", { id: userId, name: input.name }, `${role.name}, ${LEVEL_WORD[input.level]}, ${entityWords(entityIds)}`),
  );
  items.push(
    ...(await activityItems(db, c.env, {
      event: "people.invite_sent",
      actorId: viewer.id,
      text: `invited ${input.name} as ${/^[aeiou]/i.test(role.name) ? "an" : "a"} ${role.name} (${LEVEL_WORD[input.level]})`,
      place: "People",
      link: personLink(userId),
      at: now,
    })),
  );
  const [first, ...rest] = items;
  await db.batch([first!, ...rest]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await loadAccount(db, apiOrigin(c), userId));
});

routes.post("/v1/invites/:id/resend", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can send invites.");
  const db = c.var.db;
  const row = await findPerson(db, apiOrigin(c), c.req.param("id"));
  const target = row.user;
  if (target.status !== "invited") conflict(`${target.name} has already finished setup, so there is no invite to send.`);

  const now = Date.now();
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const open = and(eq(schema.invites.userId, target.id), isNull(schema.invites.acceptedAt), isNull(schema.invites.revokedAt));
  const latest = await db.select().from(schema.invites).where(open).orderBy(desc(schema.invites.createdAt)).get();
  const inviteId = latest?.id ?? newId("inv", now);
  const mail = inviteEmail(target.name, appLink(c.env, "/invite/", token));
  const items: BatchItem<"sqlite">[] = [
    latest
      ? db.update(schema.invites).set({ tokenHash, expiresAt: now + INVITE_TTL_MS, resentAt: now }).where(eq(schema.invites.id, latest.id))
      : db.insert(schema.invites).values({
          id: inviteId,
          userId: target.id,
          email: target.email,
          name: target.name,
          roleId: target.roleId,
          permissionLevel: target.permissionLevel,
          entityIds: row.entityIds,
          tokenHash,
          expiresAt: now + INVITE_TTL_MS,
          invitedBy: viewer.id,
          createdAt: now,
          resentAt: now,
        }),
    // Older links for this person stop working.
    db
      .update(schema.invites)
      .set({ revokedAt: now, revokedBy: viewer.id })
      .where(and(open, ne(schema.invites.id, inviteId))),
    db.update(schema.users).set({ invitedAt: now, updatedAt: now }).where(eq(schema.users.id, target.id)),
    outboxEmail(db, target.email, mail.subject, mail.text, now),
    auditPerson(db, c, viewer, "person.invite_resent", target, "Invite email sent again"),
    ...(await activityItems(db, c.env, { event: "people.invite_sent", actorId: viewer.id, text: `sent the invite to ${target.name} again`, place: "People", link: personLink(target.id), at: now })),
  ];
  const [first, ...rest] = items;
  await db.batch([first!, ...rest]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await loadAccount(db, apiOrigin(c), target.id));
});

routes.delete("/v1/invites/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can withdraw invites.");
  const db = c.var.db;
  const target = (await findPerson(db, apiOrigin(c), c.req.param("id"))).user;
  if (target.status !== "invited" || target.passwordHash) conflict(`${target.name} has already finished setup. Deactivate the account instead.`);
  const now = Date.now();
  await db.batch([
    db
      .update(schema.invites)
      .set({ revokedAt: now, revokedBy: viewer.id })
      .where(and(eq(schema.invites.userId, target.id), isNull(schema.invites.acceptedAt), isNull(schema.invites.revokedAt))),
    // Users have no soft-delete column: a withdrawn invite is marked in deactivated_by and hidden from every list.
    db.update(schema.users).set({ status: "deactivated", deactivatedAt: now, deactivatedBy: REVOKED_MARK, updatedAt: now }).where(eq(schema.users.id, target.id)),
    auditPerson(db, c, viewer, "person.invite_revoked", target, "Invite withdrawn before setup"),
  ]);
  return c.json({ ok: true });
});
