import { schema, type Db } from "@big-brain/db";
import type { Invite, InviteProblem } from "@big-brain/types";
import { acceptInviteBody, tokenBody } from "@big-brain/validation";
import { eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { HttpError, conflict, invalid } from "../../common/errors";
import { activityItems } from "../../common/activity";
import { kickDispatcher } from "../../common/notify";
import { newSession, setSessionCookie } from "../../common/session";
import { parseBody } from "../../common/validate";
import { sha256Hex } from "../../lib/crypto";
import { hashPassword, passwordProblem } from "../../lib/password";
import { deviceItems, runBatch } from "./helpers";

// The invite link, seen before signing in: check it, then accept it (docs/07-api, "Accounts & Security").

export const routes = new Hono<AppEnv>();

type InviteRow = typeof schema.invites.$inferSelect;

const PROBLEMS: Record<InviteProblem, string> = {
  unknown: "This invite link is not valid.",
  used: "This invite was already used.",
  expired: "This invite has expired.",
};

function problem(reason: InviteProblem): never {
  throw new HttpError("not_found", PROBLEMS[reason], 404, { reason });
}

/** The invite for a token, or `not_found` with `details.reason`. */
async function liveInvite(db: Db, token: string): Promise<InviteRow> {
  const invite = await db.select().from(schema.invites).where(eq(schema.invites.tokenHash, await sha256Hex(token))).get();
  if (!invite || invite.revokedAt !== null) return problem("unknown");
  if (invite.acceptedAt !== null) return problem("used");
  if (invite.expiresAt < Date.now()) return problem("expired");
  return invite;
}

routes.post("/v1/invites/check", async (c) => {
  const db = c.var.db;
  const { token } = await parseBody(c, tokenBody);
  const invite = await liveInvite(db, token);
  const [role, entities] = await Promise.all([
    db.select({ name: schema.roles.name }).from(schema.roles).where(eq(schema.roles.id, invite.roleId)).get(),
    invite.entityIds.length ? db.select().from(schema.entities).where(inArray(schema.entities.id, invite.entityIds)).all() : Promise.resolve([]),
  ]);
  return c.json<Invite>({
    name: invite.name,
    email: invite.email,
    roleName: role?.name ?? "Member",
    entityNames: entities.map((e) => e.name),
    level: invite.permissionLevel,
    expiresAt: new Date(invite.expiresAt).toISOString(),
  });
});

routes.post("/v1/invites/accept", async (c) => {
  const db = c.var.db;
  const body = await parseBody(c, acceptInviteBody);
  const invite = await liveInvite(db, body.token);
  const passwordIssue = passwordProblem(body.password);
  if (passwordIssue) invalid(passwordIssue, { password: passwordIssue });
  const phone = body.profile.phone || null;
  if (phone && !/^\+?[0-9 ()-]{7,20}$/.test(phone)) invalid("Enter digits only, such as +880 1712 345678.", { phone: "Enter digits only, such as +880 1712 345678." });

  const now = Date.now();
  const passwordHash = await hashPassword(body.password, c.env.PASSWORD_PEPPER, Number(c.env.PBKDF2_ITERATIONS ?? 20000));
  const existing = await db.select().from(schema.users).where(eq(schema.users.id, invite.userId)).get();
  if (existing && existing.status === "deactivated") problem("unknown");
  const profile = { name: body.profile.displayName, title: body.profile.title || null, phone };

  const items: BatchItem<"sqlite">[] = [];
  if (existing) {
    items.push(
      db
        .update(schema.users)
        .set({ ...profile, status: "active", passwordHash, mustChangePassword: false, passwordChangedAt: now, lastActiveAt: now, updatedAt: now })
        .where(eq(schema.users.id, existing.id)),
    );
  } else {
    // The invite outlived its account row (or was seeded without one): create the person from the invite.
    const email = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, invite.email)).get();
    if (email) conflict(`${invite.email} already has an account. Sign in instead.`);
    items.push(
      db.insert(schema.users).values({
        id: invite.userId,
        email: invite.email,
        ...profile,
        roleId: invite.roleId,
        permissionLevel: invite.permissionLevel,
        status: "active",
        joinedAt: now,
        passwordHash,
        passwordChangedAt: now,
        invitedAt: invite.createdAt,
        lastActiveAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: invite.invitedBy,
      }),
      ...invite.entityIds.map((entityId) =>
        db.insert(schema.userEntities).values({ userId: invite.userId, entityId, addedBy: invite.invitedBy, addedAt: now }).onConflictDoNothing(),
      ),
    );
  }
  // Every invite for this person is used up, including older links.
  items.push(db.update(schema.invites).set({ acceptedAt: now }).where(eq(schema.invites.userId, invite.userId)));

  const session = await newSession(db, c, invite.userId, "active");
  items.push(session.insert);
  // First sign-in ever: the device is remembered without a "new device" email.
  const device = await deviceItems(db, c, { id: invite.userId, email: invite.email, name: profile.name });
  items.push(...device.items);
  items.push(
    ...(await activityItems(db, c.env, {
      event: "people.invite_accepted",
      actorId: invite.userId,
      text: "accepted the invite",
      place: "People",
      link: `/people/view/?id=${encodeURIComponent(invite.userId)}`,
      at: now,
    })),
  );
  await runBatch(db, items);
  setSessionCookie(c, session.token, "active");
  kickDispatcher(c.env, c.executionCtx);
  return c.json({ ok: true });
});
