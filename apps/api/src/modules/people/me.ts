import { schema } from "@big-brain/db";
import type { AppearancePrefs, Person, SecurityOverview, TwoFactorMethod } from "@big-brain/types";
import { appearanceBody, avatarSetBody, avatarUploadBody, changeEmailBody, completeSetupBody, profileUpdateBody } from "@big-brain/validation";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { FILE_LIMITS, createUpload, getFile } from "../../common/files";
import { apiOrigin } from "../../common/people";
import { assertLevel } from "../../common/permissions";
import { requireViewer } from "../../common/session";
import { kickDispatcher, outboxEmail } from "../../common/notify";
import { profileFields } from "./profile-fields";
import { auditPerson, bad, findPerson, parseFieldBody } from "./service";
import { conflict, unauthenticated } from "../../common/errors";

// The signed-in person's own profile, photo, appearance and security summary (docs/07-api, "Accounts & Security").
// Admins and Superadmins without 2FA must still reach these: Settings and the 2FA setup page need them.

export const routes = new Hono<AppEnv>();

const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const own = { allowMissingTwoFactor: true } as const;

async function mePerson(c: Parameters<typeof apiOrigin>[0], id: string): Promise<Person> {
  return (await findPerson(c.var.db, apiOrigin(c), id)).person;
}

routes.get("/v1/me", async (c) => {
  const viewer = requireViewer(c, own);
  return c.json(await mePerson(c, viewer.id));
});

routes.patch("/v1/me", async (c) => {
  const viewer = requireViewer(c, own);
  const input = await parseFieldBody(c, profileUpdateBody);
  const set = profileFields(input);
  if (Object.keys(set).length > 0) await c.var.db.update(schema.users).set({ ...set, updatedAt: Date.now() }).where(eq(schema.users.id, viewer.id));
  return c.json(await mePerson(c, viewer.id));
});

// ----- Sign-in email: view only for everyone, a Superadmin can change their own -----

routes.patch("/v1/me/email", async (c) => {
  const viewer = requireViewer(c, own);
  assertLevel(viewer, "superadmin", "Only a Superadmin can change an email address.");
  const { email } = await parseFieldBody(c, changeEmailBody);
  const db = c.var.db;
  const current = await db.select({ email: schema.users.email, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  if (!current) unauthenticated("Sign in again.");
  if (current.email.toLowerCase() === email) return c.json(await mePerson(c, viewer.id));
  const taken = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).get();
  if (taken) conflict("Another account already uses that email address.", { field: "email" });
  const now = Date.now();
  await db.batch([
    db.update(schema.users).set({ email, updatedAt: now }).where(eq(schema.users.id, viewer.id)),
    // The old address hears about it: if this was not you, someone else has your session.
    outboxEmail(
      db,
      current.email,
      "Your Big-Matrix Ops sign-in email changed",
      `Hi ${current.name},\n\nThe sign-in email for your Big-Matrix Ops account was changed from ${current.email} to ${email}. If you did not do this, tell another Superadmin now.\n`,
      now,
    ),
    auditPerson(db, c, viewer, "person.email_changed", { id: viewer.id, name: current.name }, `Email changed from ${current.email} to ${email}`),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await mePerson(c, viewer.id));
});

// ----- Finishing account setup: a new account turns notifications on before it is done -----

routes.post("/v1/me/setup/complete", async (c) => {
  const viewer = requireViewer(c, own);
  const { notifications } = await parseFieldBody(c, completeSetupBody);
  const db = c.var.db;
  if (notifications === "on") {
    const subscription = await db
      .select({ id: schema.pushSubscriptions.id })
      .from(schema.pushSubscriptions)
      .where(and(eq(schema.pushSubscriptions.userId, viewer.id), isNull(schema.pushSubscriptions.deletedAt)))
      .get();
    if (!subscription) conflict("Notifications are not on for this device yet. Turn them on to finish setting up.");
  }
  const now = Date.now();
  // Only the first time counts; asking again changes nothing.
  await db.update(schema.users).set({ setupCompletedAt: now, updatedAt: now }).where(and(eq(schema.users.id, viewer.id), isNull(schema.users.setupCompletedAt)));
  return c.json(await mePerson(c, viewer.id));
});

// ----- Photo: ask for an upload URL, PUT the bytes to it, then point the profile at the file -----

routes.post("/v1/me/avatar/upload-url", async (c) => {
  const viewer = requireViewer(c, own);
  const input = await parseFieldBody(c, avatarUploadBody);
  return c.json(await createUpload(c, viewer, { fileName: "avatar", contentType: input.type, size: input.size, ownerModule: "avatar" }));
});

routes.put("/v1/me/avatar", async (c) => {
  const viewer = requireViewer(c, own);
  const { fileId } = await parseFieldBody(c, avatarSetBody);
  const file = await getFile(c.var.db, fileId);
  // The photo must be this person's own finished upload, so nobody can point at someone else's file.
  if (!file || file.uploadedBy !== viewer.id || file.ownerModule !== "avatar" || !file.confirmedAt) bad("avatar", "The photo did not upload. Try again.");
  if (!PHOTO_TYPES.includes(file.contentType)) bad("avatar", "Choose a PNG, JPG or WebP photo.");
  if (file.sizeBytes > (FILE_LIMITS.avatar ?? 2 * 1024 * 1024)) bad("avatar", "Choose a photo under 2 MB.");
  await c.var.db.update(schema.users).set({ avatarFileId: file.id, updatedAt: Date.now() }).where(eq(schema.users.id, viewer.id));
  return c.json(await mePerson(c, viewer.id));
});

routes.delete("/v1/me/avatar", async (c) => {
  const viewer = requireViewer(c, own);
  // The file row is kept; only the profile stops pointing at it.
  await c.var.db.update(schema.users).set({ avatarFileId: null, updatedAt: Date.now() }).where(eq(schema.users.id, viewer.id));
  return c.json(await mePerson(c, viewer.id));
});

// ----- Appearance (decision 0008) and the read-only security summary -----

routes.get("/v1/me/appearance", async (c) => {
  const viewer = requireViewer(c, own);
  const user = await c.var.db.select().from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  if (!user) unauthenticated();
  return c.json<AppearancePrefs>({
    theme: user.theme,
    mode: user.colorMode,
    accent: { standard: user.accentStandard, fui: user.accentFui },
    sounds: user.soundsOn,
  });
});

routes.put("/v1/me/appearance", async (c) => {
  const viewer = requireViewer(c, own);
  const input = await parseFieldBody(c, appearanceBody);
  // One statement; the accent is left as it is when an older client leaves it out.
  const saved = await c.var.db
    .update(schema.users)
    .set({
      theme: input.theme,
      colorMode: input.mode,
      soundsOn: input.sounds,
      ...(input.accent ? { accentStandard: input.accent.standard, accentFui: input.accent.fui } : {}),
      updatedAt: Date.now(),
    })
    .where(eq(schema.users.id, viewer.id))
    .returning({ accentStandard: schema.users.accentStandard, accentFui: schema.users.accentFui })
    .get();
  if (!saved) unauthenticated();
  return c.json<AppearancePrefs>({
    theme: input.theme,
    mode: input.mode,
    accent: { standard: saved.accentStandard, fui: saved.accentFui },
    sounds: input.sounds,
  });
});

routes.get("/v1/me/security", async (c) => {
  const viewer = requireViewer(c, own);
  const db = c.var.db;
  const user = await db.select().from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  if (!user) unauthenticated();
  const tf = user.twoFactorEnabled ? await db.select().from(schema.twoFactor).where(eq(schema.twoFactor.userId, user.id)).get() : undefined;
  const methods: TwoFactorMethod[] = [];
  if (tf?.secretEncrypted) methods.push("app");
  // Email codes can be the only method (no app and no recovery codes).
  if (user.twoFactorEnabled && user.twoFactorEmailEnabled) methods.push("email");
  return c.json<SecurityOverview>({
    twoFactorEnabled: user.twoFactorEnabled,
    twoFactorRequired: user.permissionLevel !== "member",
    methods,
    recoveryCodesLeft: tf?.recoveryCodeHashes.length ?? 0,
    passwordChangedAt: user.passwordChangedAt ? new Date(user.passwordChangedAt).toISOString() : null,
  });
});
