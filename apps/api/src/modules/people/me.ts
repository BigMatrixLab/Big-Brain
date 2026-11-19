import { schema } from "@big-brain/db";
import type { AppearancePrefs, Person, SecurityOverview, TwoFactorMethod } from "@big-brain/types";
import { appearanceBody, avatarSetBody, avatarUploadBody, profileUpdateBody } from "@big-brain/validation";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { FILE_LIMITS, createUpload, getFile } from "../../common/files";
import { apiOrigin } from "../../common/people";
import { requireViewer } from "../../common/session";
import { bad, findPerson, parseFieldBody } from "./service";
import { unauthenticated } from "../../common/errors";

// The signed-in person's own profile, photo, appearance and security summary (docs/07-api, "Accounts & Security").
// Admins and Superadmins without 2FA must still reach these: Settings and the 2FA setup page need them.

export const routes = new Hono<AppEnv>();

const PHONE = /^\+?[0-9 ()-]{7,20}$/;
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
  const set: Partial<typeof schema.users.$inferInsert> = {};
  if (input.name !== undefined) {
    const name = input.name.trim().replace(/\s+/g, " ");
    if (!name) bad("name", "Enter your name as you want colleagues to see it.");
    if (name.length > 80) bad("name", "Keep your name to 80 characters or fewer.");
    set.name = name;
  }
  if (input.phone !== undefined) {
    const phone = input.phone.trim();
    if (phone && !PHONE.test(phone)) bad("phone", "Enter a phone number with digits only, such as +880 1712 345678.");
    set.phone = phone || null;
  }
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title.length > 80) bad("title", "Keep your title to 80 characters or fewer.");
    set.title = title || null;
  }
  if (Object.keys(set).length > 0) await c.var.db.update(schema.users).set({ ...set, updatedAt: Date.now() }).where(eq(schema.users.id, viewer.id));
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
  if (tf && user.twoFactorEmailEnabled) methods.push("email");
  return c.json<SecurityOverview>({
    twoFactorEnabled: user.twoFactorEnabled,
    twoFactorRequired: user.permissionLevel !== "member",
    methods,
    recoveryCodesLeft: tf?.recoveryCodeHashes.length ?? 0,
    passwordChangedAt: user.passwordChangedAt ? new Date(user.passwordChangedAt).toISOString() : null,
  });
});
