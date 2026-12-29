import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { id, stamps } from "./columns";

// Accounts, roles, entities and sessions (docs/08-database, "Accounts & Security").

export const entities = sqliteTable("entities", {
  id: text("id").primaryKey(), // "solutions" | "lab"
  name: text("name").notNull(), // "Company"
  legalName: text("legal_name").notNull(),
  referencePrefix: text("reference_prefix").notNull(), // "BMS", "BML"
  letterheadSettings: text("letterhead_settings", { mode: "json" }),
});

export const roles = sqliteTable("roles", {
  id: id(),
  name: text("name").notNull().unique(),
  colorHex: text("color_hex").notNull(),
  defaultPermissionLevel: text("default_permission_level", { enum: ["member", "admin", "superadmin"] }).notNull(),
  isSuperadminRole: integer("is_superadmin_role", { mode: "boolean" }).notNull().default(false),
  logbookExempt: integer("logbook_exempt", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  ...stamps,
});

export const users = sqliteTable(
  "user",
  {
    id: id(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    title: text("title"),
    phone: text("phone"),
    avatarFileId: text("avatar_file_id"),
    /** A Superadmin's uploaded signature image (a file id). Null when none. */
    signatureFileId: text("signature_file_id"),
    /** A Superadmin let this person use the Fund tracker (Superadmins always can). Migration 0037. */
    fundTrackerAccess: integer("fund_tracker_access", { mode: "boolean" }).notNull().default(false),
    /** A Superadmin's choice about the Git Organizer: true gave it, false took it away, null is the level's default. Migration 0044. */
    gitOrganizerAccess: integer("git_organizer_access", { mode: "boolean" }),
    roleId: text("role_id").notNull(),
    permissionLevel: text("permission_level", { enum: ["member", "admin", "superadmin"] }).notNull(),
    status: text("status", { enum: ["invited", "active", "deactivated"] }).notNull(),
    joinedAt: integer("joined_at").notNull(),
    /** PBKDF2 hash string with its parameters (lib/password.ts). Null until the invite is accepted. */
    passwordHash: text("password_hash"),
    mustChangePassword: integer("must_change_password", { mode: "boolean" }).notNull().default(false),
    /** A Superadmin-issued temporary password expires (24 hours) and works once. */
    tempPasswordExpiresAt: integer("temp_password_expires_at"),
    passwordChangedAt: integer("password_changed_at"),
    twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" }).notNull().default(false),
    twoFactorEmailEnabled: integer("two_factor_email_enabled", { mode: "boolean" }).notNull().default(false),
    theme: text("theme", { enum: ["standard", "fui"] }).notNull().default("standard"),
    colorMode: text("color_mode", { enum: ["auto", "light", "dark"] }).notNull().default("auto"),
    /** The SQL default is the original amber (changing it would rebuild the table); the app sets DEFAULT_ACCENTS when it creates a person. */
    accentStandard: text("accent_standard", { enum: ["green", "amber", "blue", "violet", "pink", "teal", "graphite", "orange", "lime", "cyan", "fuchsia", "navy", "slate", "sage"] }).notNull().default("amber"),
    accentFui: text("accent_fui", { enum: ["green", "cyan", "teal", "lime", "amber", "magenta", "orange", "lemon", "purple", "sakura", "mint", "radium", "arc", "fuchsia"] }).notNull().default("green"),
    soundsOn: integer("sounds_on", { mode: "boolean" }).notNull().default(false),
    invitedAt: integer("invited_at"),
    deactivatedAt: integer("deactivated_at"),
    deactivatedBy: text("deactivated_by"),
    /** Offboarding: the Dhaka day the account is deactivated at 18:00 (job "scheduled-deactivations"). Null when nothing is scheduled. */
    deactivateOn: text("deactivate_on"),
    deactivateScheduledBy: text("deactivate_scheduled_by"),
    lastActiveAt: integer("last_active_at"),
    /**
     * When the person finished opening their account: they turned notifications on (or their device cannot).
     * Null for someone who accepted an invite and has not finished; the app sends them to /welcome/ until they do.
     * People who had accounts before this existed were given their join date.
     */
    setupCompletedAt: integer("setup_completed_at"),
    ...stamps,
  },
  (t) => [index("user_role_idx").on(t.roleId)],
);

export const userEntities = sqliteTable(
  "user_entities",
  {
    userId: text("user_id").notNull(),
    entityId: text("entity_id").notNull(),
    addedBy: text("added_by"),
    addedAt: integer("added_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.entityId] })],
);

/**
 * A browser session. `stage` is "active" once sign-in is complete; "two_factor"
 * and "change_password" are pending sign-ins that only the matching auth routes accept.
 */
export const sessions = sqliteTable(
  "session",
  {
    id: id(),
    userId: text("user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    stage: text("stage", { enum: ["active", "two_factor", "change_password"] }).notNull(),
    expiresAt: integer("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    city: text("city"),
    createdAt: integer("created_at").notNull(),
    lastActiveAt: integer("last_active_at").notNull(),
    /** Counts wrong second-step codes on a pending sign-in. */
    failedCodes: integer("failed_codes").notNull().default(0),
    /** Hash of the last emailed sign-in code and when it expires. */
    emailCodeHash: text("email_code_hash"),
    emailCodeExpiresAt: integer("email_code_expires_at"),
    emailCodeSentAt: integer("email_code_sent_at"),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

/** Authenticator secret (encrypted) and hashed recovery codes. */
export const twoFactor = sqliteTable("two_factor", {
  userId: text("user_id").primaryKey(),
  /** AES-GCM encrypted base32 secret (lib/crypto.ts). Null while only email codes are on. */
  secretEncrypted: text("secret_encrypted"),
  /** Pending secret during setup, before the first code confirms it. */
  pendingSecretEncrypted: text("pending_secret_encrypted"),
  /** JSON array of SHA-256 hashes of unused recovery codes. */
  recoveryCodeHashes: text("recovery_code_hashes", { mode: "json" }).$type<string[]>().notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** Passkeys (decision 0023). Only public keys: nothing here can sign in by itself. Removing sets `removed_at`. */
export const passkeys = sqliteTable(
  "passkeys",
  {
    id: id(),
    userId: text("user_id").notNull(),
    /** The device's id for it, base64url. */
    credentialId: text("credential_id").notNull().unique(),
    /** SPKI, base64url. */
    publicKey: text("public_key").notNull(),
    /** COSE id: -7 (ES256) or -257 (RS256). */
    algorithm: integer("algorithm").notNull(),
    signCount: integer("sign_count").notNull(),
    transports: text("transports", { mode: "json" }).$type<string[]>().notNull(),
    synced: integer("synced", { mode: "boolean" }).notNull(),
    name: text("name").notNull(),
    createdAt: integer("created_at").notNull(),
    lastUsedAt: integer("last_used_at"),
    removedAt: integer("removed_at"),
    removedBy: text("removed_by"),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
);

/** Challenges already used, so an answer cannot be sent twice. The housekeeping job drops expired ones. */
export const passkeyChallenges = sqliteTable("passkey_challenges", {
  challengeHash: text("challenge_hash").primaryKey(),
  expiresAt: integer("expires_at").notNull(),
});

export const invites = sqliteTable("invites", {
  id: id(),
  userId: text("user_id").notNull(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  roleId: text("role_id").notNull(),
  permissionLevel: text("permission_level", { enum: ["member", "admin", "superadmin"] }).notNull(),
  entityIds: text("entity_ids", { mode: "json" }).$type<string[]>().notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  invitedBy: text("invited_by").notNull(),
  createdAt: integer("created_at").notNull(),
  resentAt: integer("resent_at"),
  acceptedAt: integer("accepted_at"),
  revokedAt: integer("revoked_at"),
  revokedBy: text("revoked_by"),
});

/** Self-service reset links ("forgot password"). */
export const passwordResetTokens = sqliteTable("password_reset_tokens", {
  id: id(),
  userId: text("user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  createdAt: integer("created_at").notNull(),
});

export const passwordResetRequests = sqliteTable("password_reset_requests", {
  id: id(),
  userId: text("user_id").notNull(),
  status: text("status", { enum: ["requested", "issued", "used", "expired"] }).notNull(),
  handledBy: text("handled_by"),
  tempExpiresAt: integer("temp_expires_at"),
  createdAt: integer("created_at").notNull(),
});

/** Sign-in rate limiting, keyed by "account:<email>" or "ip:<address>". */
export const loginThrottle = sqliteTable("login_throttle", {
  key: text("key").primaryKey(),
  failedCount: integer("failed_count").notNull(),
  windowStartedAt: integer("window_started_at").notNull(),
  lockedUntil: integer("locked_until"),
});

/** Devices a person has signed in from, for the new-device email. */
export const knownDevices = sqliteTable(
  "known_devices",
  {
    userId: text("user_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    firstSeenAt: integer("first_seen_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.fingerprint] })],
);
