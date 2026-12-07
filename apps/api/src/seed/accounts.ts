import { schema } from "@big-brain/db";
import { DEFAULT_ACCENTS } from "@big-brain/types";
import { entities as fixtureEntities, people as fixturePeople, roles as fixtureRoles } from "@big-brain/api-client/mock/fixtures";
import { hashRecoveryCode } from "../lib/recovery-codes";
import { seedRows, type ModuleSeed } from "./types";

/**
 * Demo accounts. Every active person signs in with DEMO_PASSWORD. People with
 * 2FA use DEMO_TOTP_SECRET in an authenticator app, the recovery code ABCD-EFGH,
 * or (development only) DEV_FIXED_2FA_CODE from .dev.vars.
 */
export const DEMO_PASSWORD = "correct-horse-battery";
export const DEMO_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
export const DEMO_RECOVERY_CODES = ["ABCD-EFGH", "BCDE-FGHJ", "CDEF-GHJK", "DEFG-HJKL", "EFGH-JKLM", "FGHJ-KLMN", "GHJK-LMNP", "HJKL-MNPQ", "JKLM-NPQR", "KLMN-PQRS"];

const PREFIX: Record<string, string> = { solutions: "BMS", lab: "BML" };

export const seedAccounts: ModuleSeed = async (ctx) => {
  const now = ctx.now;
  const roleList = Object.values(fixtureRoles);
  const passwordHash = await ctx.hashPassword(DEMO_PASSWORD);
  const totp = await ctx.encrypt(DEMO_TOTP_SECRET);
  const recovery = await Promise.all(DEMO_RECOVERY_CODES.map(hashRecoveryCode));

  return [
    seedRows(
      schema.entities,
      fixtureEntities.map((e) => ({ id: e.id, name: e.name, legalName: e.legalName, referencePrefix: PREFIX[e.id] ?? e.id.toUpperCase(), letterheadSettings: null })),
    ),
    seedRows(
      schema.roles,
      roleList.map((r, i) => ({
        id: r.id,
        name: r.name,
        colorHex: r.color,
        defaultPermissionLevel: r.defaultLevel,
        isSuperadminRole: r.defaultLevel === "superadmin",
        logbookExempt: r.id === "role_ceo",
        sortOrder: i,
        createdAt: now,
        updatedAt: now,
        createdBy: null,
      })),
    ),
    seedRows(
      schema.users,
      fixturePeople.map((p) => ({
        id: p.id,
        email: p.email,
        name: p.name,
        title: p.title ?? null,
        phone: p.phone ?? null,
        avatarFileId: null,
        roleId: p.role.id,
        permissionLevel: p.level,
        status: p.status,
        joinedAt: Date.parse(p.joinedAt),
        passwordHash: p.status === "invited" ? null : passwordHash,
        mustChangePassword: false,
        passwordChangedAt: null,
        twoFactorEnabled: p.twoFactorEnabled,
        twoFactorEmailEnabled: p.twoFactorEnabled,
        theme: "standard" as const,
        colorMode: "auto" as const,
        // Seeded people are long-standing accounts: nothing left to set up.
        setupCompletedAt: p.status === "invited" ? null : Date.parse(p.joinedAt),
        accentStandard: DEFAULT_ACCENTS.standard,
        accentFui: DEFAULT_ACCENTS.fui,
        soundsOn: false,
        invitedAt: Date.parse(p.joinedAt),
        deactivatedAt: p.status === "deactivated" ? Date.parse("2026-09-30T12:00:00Z") : null,
        deactivatedBy: p.status === "deactivated" ? "usr_tanvir" : null,
        lastActiveAt: p.status === "active" ? ctx.fixtureNow - 3_600_000 : null,
        createdAt: Date.parse(p.joinedAt),
        updatedAt: now,
        createdBy: "usr_tanvir",
      })),
    ),
    seedRows(
      schema.userEntities,
      fixturePeople.flatMap((p) => p.entityIds.map((entityId) => ({ userId: p.id, entityId, addedBy: "usr_tanvir", addedAt: Date.parse(p.joinedAt) }))),
    ),
    seedRows(
      schema.twoFactor,
      fixturePeople.filter((p) => p.twoFactorEnabled).map((p) => ({ userId: p.id, secretEncrypted: totp, pendingSecretEncrypted: null, recoveryCodeHashes: recovery, updatedAt: now })),
    ),
  ];
};
