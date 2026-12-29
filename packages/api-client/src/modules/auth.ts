import type {
  AcceptInviteInput,
  ChangePasswordInput,
  ConfirmTwoFactorInput,
  ConfirmTwoFactorResult,
  EmailCodeSent,
  ForgotPasswordInput,
  Invite,
  InviteProblem,
  Person,
  ResetPasswordInput,
  ResetTokenInfo,
  SessionState,
  SignInInput,
  SignInResult,
  TwoFactorMethod,
  TwoFactorSetup,
  VerifyTwoFactorInput,
} from "@big-brain/types";
import { PASSWORD_MIN_LENGTH } from "@big-brain/types";
import { ApiError } from "../errors";
import type { Http } from "../http";
import { entities, people, roles } from "../mock/fixtures";
import { setMockSettings } from "../mock/scenario";
import { invalid, mockRead, mockShellRead, mockWrite, viewer } from "../mock/transport";
import { MOCK_WRONG_PASSWORD, mockOwnPasswordChanged, mockRegenerateRecoveryCodes } from "./people";

/**
 * Accounts and security: sign in, the second step, password reset, invites,
 * password change and two-step sign-in (2FA) with its recovery codes.
 * This module owns every password and 2FA write; `people.security()` only
 * reads the summary for Settings. The http version calls apps/api, which
 * wraps Better Auth under /api/auth/* and answers in these shapes.
 */
export interface AuthApi {
  /** Whether this browser has a session. */
  session(): Promise<SessionState>;
  signIn(input: SignInInput): Promise<SignInResult>;
  /**
   * Second step. Wrong codes throw `invalid_input` with `details.attemptsLeft`.
   * Resolves with `next: "change_password"` after a temporary password (the API), or nothing (done).
   */
  verifyTwoFactor(input: VerifyTwoFactorInput): Promise<SignInResult | void>;
  /** Emails a code for the second step. */
  sendEmailCode(): Promise<EmailCodeSent>;
  signOut(): Promise<void>;
  /** Always succeeds for a well-formed email, so it never reveals who has an account. */
  forgotPassword(input: ForgotPasswordInput): Promise<void>;
  /** Checks a reset link before the person types a new password. `not_found` when it no longer works. */
  checkResetToken(token: string): Promise<ResetTokenInfo>;
  resetPassword(input: ResetPasswordInput): Promise<void>;
  /** `not_found` with `details.reason` ("unknown", "expired", "used") when the link no longer works. */
  getInvite(token: string): Promise<Invite>;
  /** Sets the password and profile, and signs the person in. */
  acceptInvite(input: AcceptInviteInput): Promise<void>;
  startTwoFactorSetup(): Promise<TwoFactorSetup>;
  confirmTwoFactor(input: ConfirmTwoFactorInput): Promise<ConfirmTwoFactorResult>;
  /** The other way to set up 2FA: emails a 6-digit code to the account address. Type it back with `confirmEmailTwoFactor`. */
  sendEmailTwoFactorSetup(): Promise<EmailCodeSent>;
  /** Turns on email codes for two-step sign-in when the emailed code is right. No app and no recovery codes. */
  confirmEmailTwoFactor(input: ConfirmTwoFactorInput): Promise<void>;
  /**
   * Without `current`: finishes a sign-in with a temporary password.
   * With it: the signed-in person changes their own password (Settings).
   * Field problems come back as `invalid_input` with `details.current` or `details.next`.
   */
  changePassword(input: ChangePasswordInput): Promise<void>;
  /** Ten new recovery codes, shown once. The old ones stop working. Needs 2FA on (`conflict` otherwise). */
  regenerateRecoveryCodes(): Promise<string[]>;
}

/* ---------- Browser-side flags shared by both modes ---------- */

/** sessionStorage flag the app shell reads to show the 2FA reminder and missing Log Book weeks. */
export const FRESH_SIGN_IN_KEY = "bb.freshSignIn";

function safeStorage(kind: "localStorage" | "sessionStorage"): Storage | undefined {
  try {
    return (globalThis as Record<string, unknown>)[kind] as Storage | undefined;
  } catch {
    return undefined;
  }
}

export function markFreshSignIn(): void {
  try {
    safeStorage("sessionStorage")?.setItem(FRESH_SIGN_IN_KEY, "1");
  } catch {
    // Blocked storage only means the sign-in prompts are skipped.
  }
}

function clearFreshSignIn(): void {
  try {
    safeStorage("sessionStorage")?.removeItem(FRESH_SIGN_IN_KEY);
  } catch {
    // Nothing to clear.
  }
}

/* ---------- Mock ---------- */

/** Mock credentials, also listed in the auth module README. */
export const MOCK_AUTH = {
  password: "correct-horse-battery",
  /** Signs in and then asks for a new password, like a Superadmin-issued temporary password. */
  temporaryPassword: "temporary-pass",
  code: "123456",
  recoveryCode: "ABCD-EFGH",
  inviteToken: "demo-invite",
  adminInviteToken: "admin-invite",
  expiredInviteToken: "expired-invite",
  resetToken: "demo-reset",
} as const;

const MAX_TRIES = 5;
const LOCK_MS = 15 * 60_000;
const RESEND_SECONDS = 30;

const SESSION_KEY = "bb.mock.session";
const PENDING_KEY = "bb.mock.pendingSignIn";
const TRUSTED_KEY = "bb.mock.trustedDevices";

interface Pending {
  personId: string;
  kind: "two_factor" | "change_password";
  tries: number;
  emailSent: boolean;
}

interface Failures {
  count: number;
  lockedUntil: number;
}

interface MockInvite {
  invite: Omit<Invite, "expiresAt">;
  /** Days from now; negative means expired. */
  expiresInDays: number;
  personId: string;
  used: boolean;
}

/** In-memory fallback so the mock also works where storage is blocked (and in tests). */
const memory = new Map<string, string>();

function read(kind: "localStorage" | "sessionStorage", key: string): string | null {
  try {
    const storage = safeStorage(kind);
    if (storage) return storage.getItem(key);
  } catch {
    // Fall through to memory.
  }
  return memory.get(`${kind}:${key}`) ?? null;
}

function write(kind: "localStorage" | "sessionStorage", key: string, value: string | null): void {
  try {
    const storage = safeStorage(kind);
    if (storage) {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
      return;
    }
  } catch {
    // Fall through to memory.
  }
  if (value === null) memory.delete(`${kind}:${key}`);
  else memory.set(`${kind}:${key}`, value);
}

const failures = new Map<string, Failures>();
const passwords = new Map<string, string>();
/** Refused when changing a password from Settings. */
const COMMON_PASSWORDS = ["password1234", "123456789012", "qwertyuiop12", "bigbrain1234", "bigmatrix123"];
let setupSecret: string | null = null;

function freshInvites(): Record<string, MockInvite> {
  return {
    [MOCK_AUTH.inviteToken]: {
      invite: { name: "Ruma Begum", email: "ruma@big-matrix.com", roleName: roles.researchAssistant.name, entityNames: ["Lab"], level: "member" },
      expiresInDays: 5,
      personId: "usr_ruma",
      used: false,
    },
    [MOCK_AUTH.adminInviteToken]: {
      invite: {
        name: "Shirin Sultana",
        email: "shirin@big-matrix.com",
        roleName: roles.projectManager.name,
        entityNames: ["Company", "Lab"],
        level: "admin",
      },
      expiresInDays: 6,
      personId: "usr_shirin",
      used: false,
    },
    [MOCK_AUTH.expiredInviteToken]: {
      invite: { name: "Ruma Begum", email: "ruma@big-matrix.com", roleName: roles.researchAssistant.name, entityNames: ["Lab"], level: "member" },
      expiresInDays: -2,
      personId: "usr_ruma",
      used: false,
    },
  };
}

let invites = freshInvites();

/** Clears mock auth state between tests. */
export function resetMockAuth(): void {
  failures.clear();
  passwords.clear();
  memory.clear();
  setupSecret = null;
  invites = freshInvites();
  for (const key of [SESSION_KEY, TRUSTED_KEY]) write("localStorage", key, null);
  for (const key of [PENDING_KEY, FRESH_SIGN_IN_KEY]) write("sessionStorage", key, null);
}

function passwordFor(personId: string): string {
  return passwords.get(personId) ?? MOCK_AUTH.password;
}

function getPending(): Pending | null {
  const raw = read("sessionStorage", PENDING_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Pending>;
    if (typeof parsed.personId !== "string" || (parsed.kind !== "two_factor" && parsed.kind !== "change_password")) return null;
    return { personId: parsed.personId, kind: parsed.kind, tries: Number(parsed.tries) || 0, emailSent: Boolean(parsed.emailSent) };
  } catch {
    return null;
  }
}

function setPending(pending: Pending | null): void {
  write("sessionStorage", PENDING_KEY, pending ? JSON.stringify(pending) : null);
}

function trustedDevices(): string[] {
  try {
    const parsed: unknown = JSON.parse(read("localStorage", TRUSTED_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function trustDevice(personId: string): void {
  write("localStorage", TRUSTED_KEY, JSON.stringify([...new Set([...trustedDevices(), personId])]));
}

function isSignedIn(): boolean {
  // Signed in by default, so the app can be clicked through without signing in.
  return read("localStorage", SESSION_KEY) !== "signed-out";
}

/** Signs a person in to the mock; also used by passkeys. */
export function completeMockSignIn(personId: string): void {
  completeSignIn(personId);
}

function completeSignIn(personId: string): void {
  setPending(null);
  write("localStorage", SESSION_KEY, "signed-in");
  setMockSettings({ viewerId: personId });
  markFreshSignIn();
}

function rateLimited(message = "Too many attempts. Try again in 15 minutes."): never {
  throw new ApiError("rate_limited", message, 429, { retryAfterSeconds: LOCK_MS / 1000 });
}

function unauthenticated(message: string): never {
  throw new ApiError("unauthenticated", message, 401);
}

function personByEmail(email: string): Person | undefined {
  const key = email.trim().toLowerCase();
  return people.find((p) => p.email.toLowerCase() === key && p.status === "active");
}

/** "ayesha@big-matrix.com" -> "ay***@big-matrix.com". */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 2)}***@${domain}`;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkPassword(password: string, field = "password"): void {
  if (password.length < PASSWORD_MIN_LENGTH) {
    invalid(`Use at least ${PASSWORD_MIN_LENGTH} characters.`, { [field]: `Use at least ${PASSWORD_MIN_LENGTH} characters.` });
  }
}

function recordFailure(key: string): never {
  const entry = failures.get(key) ?? { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_TRIES) {
    entry.lockedUntil = Date.now() + LOCK_MS;
    entry.count = 0;
    failures.set(key, entry);
    rateLimited();
  }
  failures.set(key, entry);
  invalid("Email or password is wrong", { attemptsLeft: MAX_TRIES - entry.count });
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
// No 0/O or 1/I/L, so codes are easy to read back.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomString(alphabet: string, length: number): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function normaliseRecovery(code: string): string {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

function inviteFor(token: string): MockInvite {
  const entry = invites[token];
  const problem = (reason: InviteProblem, message: string): never => {
    throw new ApiError("not_found", message, 404, { reason });
  };
  if (!entry) return problem("unknown", "This invite link is not valid.");
  if (entry.used) return problem("used", "This invite was already used.");
  if (entry.expiresInDays < 0) return problem("expired", "This invite has expired.");
  return entry;
}

function expiresAt(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

export function mockAuthApi(): AuthApi {
  return {
    session: () => mockShellRead(() => ({ signedIn: isSignedIn() })),

    signIn: ({ email, password }) =>
      mockWrite((): SignInResult => {
        const key = email.trim().toLowerCase();
        const lock = failures.get(key);
        if (lock && lock.lockedUntil > Date.now()) rateLimited();
        const person = personByEmail(key);
        const temporary = password === MOCK_AUTH.temporaryPassword;
        if (!person || (!temporary && password !== passwordFor(person.id))) recordFailure(key);
        failures.delete(key);
        if (temporary) {
          setPending({ personId: person.id, kind: "change_password", tries: 0, emailSent: false });
          return { next: "change_password" };
        }
        if (person.twoFactorEnabled && !trustedDevices().includes(person.id)) {
          setPending({ personId: person.id, kind: "two_factor", tries: 0, emailSent: false });
          const methods: TwoFactorMethod[] = ["app", "email"];
          return { next: "two_factor", methods };
        }
        completeSignIn(person.id);
        return { next: "done" };
      }),

    verifyTwoFactor: ({ code, method, rememberDevice }) =>
      mockWrite(() => {
        const pending = getPending();
        if (!pending || pending.kind !== "two_factor") unauthenticated("Your sign-in timed out. Sign in again.");
        const ok =
          method === "recovery"
            ? normaliseRecovery(code) === normaliseRecovery(MOCK_AUTH.recoveryCode)
            : code.trim() === MOCK_AUTH.code && (method === "app" || pending.emailSent);
        if (!ok) {
          const tries = pending.tries + 1;
          if (tries >= MAX_TRIES) {
            setPending(null);
            rateLimited("Too many wrong codes. Sign in again in 15 minutes.");
          }
          setPending({ ...pending, tries });
          invalid(method === "recovery" ? "That recovery code is not right, or it was already used." : "That code is not right.", {
            attemptsLeft: MAX_TRIES - tries,
          });
        }
        if (rememberDevice) trustDevice(pending.personId);
        completeSignIn(pending.personId);
      }),

    sendEmailCode: () =>
      mockWrite((): EmailCodeSent => {
        const pending = getPending();
        if (!pending || pending.kind !== "two_factor") unauthenticated("Your sign-in timed out. Sign in again.");
        const person = people.find((p) => p.id === pending.personId);
        setPending({ ...pending, emailSent: true });
        return { sentTo: maskEmail(person?.email ?? ""), resendInSeconds: RESEND_SECONDS };
      }),

    signOut: () =>
      mockWrite(() => {
        write("localStorage", SESSION_KEY, "signed-out");
        setPending(null);
        clearFreshSignIn();
      }),

    forgotPassword: ({ email }) =>
      mockWrite(() => {
        if (!EMAIL_PATTERN.test(email.trim())) {
          invalid("Enter an email like name@big-matrix.com.", { email: "Enter an email like name@big-matrix.com." });
        }
        // Same answer whether or not the account exists.
      }),

    checkResetToken: (token) =>
      mockRead((): ResetTokenInfo => {
        if (token !== MOCK_AUTH.resetToken) throw new ApiError("not_found", "This reset link has expired or was already used.", 404);
        return { email: maskEmail("ayesha@big-matrix.com") };
      }),

    resetPassword: ({ token, password }) =>
      mockWrite(() => {
        if (token !== MOCK_AUTH.resetToken) throw new ApiError("not_found", "This reset link has expired or was already used.", 404);
        checkPassword(password);
        passwords.set("usr_ayesha", password);
        failures.delete("ayesha@big-matrix.com");
      }),

    getInvite: (token) =>
      mockRead((): Invite => {
        const entry = inviteFor(token);
        return { ...entry.invite, expiresAt: expiresAt(entry.expiresInDays) };
      }),

    acceptInvite: ({ token, password, profile }) =>
      mockWrite(() => {
        const entry = inviteFor(token);
        checkPassword(password);
        const displayName = profile.displayName.trim();
        if (!displayName) invalid("Enter your name as colleagues should see it.", { displayName: "Enter your name as colleagues should see it." });
        const details = {
          name: displayName,
          title: profile.title?.trim() || undefined,
          phone: profile.phone?.trim() || undefined,
        };
        const existing = people.find((p) => p.id === entry.personId);
        if (existing) {
          Object.assign(existing, details, { status: "active" });
        } else {
          people.push({
            id: entry.personId,
            email: entry.invite.email,
            role: roles.projectManager,
            level: entry.invite.level,
            entityIds: entities.filter((e) => entry.invite.entityNames.includes(e.name)).map((e) => e.id),
            status: "active",
            logBookExempt: false,
            twoFactorEnabled: false,
            joinedAt: new Date().toISOString(),
            ...details,
          });
        }
        passwords.set(entry.personId, password);
        entry.used = true;
        completeSignIn(entry.personId);
      }),

    startTwoFactorSetup: () =>
      mockWrite((): TwoFactorSetup => {
        if (!isSignedIn()) unauthenticated("Sign in to set up two-step sign-in.");
        setupSecret = randomString(BASE32, 32);
        const label = encodeURIComponent(`Big-Matrix Ops:${viewer().email}`);
        return {
          secret: setupSecret,
          otpauthUrl: `otpauth://totp/${label}?secret=${setupSecret}&issuer=Big-Matrix%20Ops&algorithm=SHA1&digits=6&period=30`,
        };
      }),

    confirmTwoFactor: ({ code }) =>
      mockWrite((): ConfirmTwoFactorResult => {
        if (!setupSecret) throw new ApiError("conflict", "This setup has expired. Start again to get a new QR code.", 409);
        if (code.trim() !== MOCK_AUTH.code) {
          invalid("That code is not right. Enter the newest code from the app.", { code: "That code is not right." });
        }
        setupSecret = null;
        const me = people.find((p) => p.id === viewer().id);
        if (me) me.twoFactorEnabled = true;
        const recoveryCodes = Array.from({ length: 10 }, () => {
          const raw = randomString(CODE_ALPHABET, 8);
          return `${raw.slice(0, 4)}-${raw.slice(4)}`;
        });
        return { recoveryCodes };
      }),

    sendEmailTwoFactorSetup: () =>
      mockWrite((): EmailCodeSent => {
        if (!isSignedIn()) unauthenticated("Sign in to set up two-step sign-in.");
        return { sentTo: maskEmail(viewer().email), resendInSeconds: RESEND_SECONDS };
      }),

    confirmEmailTwoFactor: ({ code }) =>
      mockWrite((): void => {
        if (!isSignedIn()) unauthenticated("Sign in to set up two-step sign-in.");
        if (code.trim() !== MOCK_AUTH.code) invalid("That code is not right. Check the newest email.", { code: "That code is not right." });
        const me = people.find((p) => p.id === viewer().id);
        if (me) me.twoFactorEnabled = true;
      }),

    changePassword: ({ current, next }) =>
      mockWrite(() => {
        const pending = getPending();
        const forced = pending?.kind === "change_password";
        if (!forced && !isSignedIn()) unauthenticated("Sign in to change your password.");
        const personId = forced ? pending.personId : viewer().id;
        if (!forced) {
          // Settings: in the mock any current password works except MOCK_WRONG_PASSWORD.
          if (!current) invalid("Enter your current password.", { current: "Enter your current password." });
          if (current === MOCK_WRONG_PASSWORD) {
            invalid("That is not your current password. Check it and try again.", { current: "That is not your current password. Check it and try again." });
          }
        }
        checkPassword(next, "next");
        if (next === MOCK_AUTH.temporaryPassword || next === current) {
          invalid("Choose a password you have not used here before.", { next: "Choose a password you have not used here before." });
        }
        if (!forced && COMMON_PASSWORDS.includes(next.toLowerCase())) {
          invalid("That password is too common. Try a short sentence instead.", { next: "That password is too common. Try a short sentence instead." });
        }
        passwords.set(personId, next);
        if (forced) completeSignIn(personId);
        else mockOwnPasswordChanged();
      }),

    regenerateRecoveryCodes: () =>
      mockWrite(() => {
        if (!isSignedIn()) unauthenticated("Sign in to manage your recovery codes.");
        return mockRegenerateRecoveryCodes();
      }),
  };
}

/* ---------- HTTP ---------- */

export function httpAuthApi(http: Http): AuthApi {
  return {
    session: () => http.get("/auth/session"),
    signIn: async (input) => {
      const result = await http.post<SignInResult>("/auth/sign-in", input);
      if (result.next === "done") markFreshSignIn();
      return result;
    },
    verifyTwoFactor: async (input) => {
      const result = await http.post<SignInResult | null>("/auth/two-factor/verify", input);
      if (result?.next !== "change_password") markFreshSignIn();
      return result ?? undefined;
    },
    sendEmailCode: () => http.post("/auth/two-factor/send-email-code"),
    signOut: async () => {
      await http.post("/auth/sign-out");
      clearFreshSignIn();
    },
    forgotPassword: (input) => http.post("/auth/forgot-password", input),
    checkResetToken: (token) => http.post("/auth/reset-password/check", { token }),
    resetPassword: (input) => http.post("/auth/reset-password", input),
    // Tokens travel in the body, never in a path, so they stay out of request logs.
    getInvite: (token) => http.post("/v1/invites/check", { token }),
    acceptInvite: async (input) => {
      await http.post("/v1/invites/accept", input);
      markFreshSignIn();
    },
    startTwoFactorSetup: () => http.post("/auth/two-factor/setup"),
    confirmTwoFactor: (input) => http.post("/auth/two-factor/confirm", input),
    sendEmailTwoFactorSetup: () => http.post("/auth/two-factor/email/send"),
    confirmEmailTwoFactor: async (input) => {
      await http.post("/auth/two-factor/email/confirm", input);
    },
    changePassword: async (input) => {
      await http.post("/auth/change-password", input);
      // Without `current`, this finished a sign-in with a temporary password.
      if (input.current === undefined) markFreshSignIn();
    },
    regenerateRecoveryCodes: async () => (await http.post<{ codes: string[] }>("/auth/two-factor/recovery-codes")).codes,
  };
}
