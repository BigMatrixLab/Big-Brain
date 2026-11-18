import type { Level } from "./core";

/** Shortest password the API accepts (docs/09-security). */
export const PASSWORD_MIN_LENGTH = 12;

/** Second-step methods a person has turned on. */
export type TwoFactorMethod = "app" | "email";

/** What the person types at the second step: an app code, an email code or a recovery code. */
export type SecondStepMethod = TwoFactorMethod | "recovery";

export interface SessionState {
  signedIn: boolean;
}

export interface SignInInput {
  email: string;
  password: string;
}

/**
 * What the app does after a correct email and password:
 * `done` opens the app, `two_factor` asks for the second step,
 * `change_password` asks for a new password (signed in with a temporary one).
 */
export type SignInNext = "done" | "two_factor" | "change_password";

export interface SignInResult {
  next: SignInNext;
  /** With `two_factor`: the methods the person can use, authenticator first. */
  methods?: TwoFactorMethod[];
}

export interface VerifyTwoFactorInput {
  code: string;
  method: SecondStepMethod;
  /** Skip the second step on this device for 30 days. */
  rememberDevice?: boolean;
}

export interface EmailCodeSent {
  /** Masked address the code went to: "ay***@big-matrix.com". */
  sentTo: string;
  /** Seconds before another code can be sent. */
  resendInSeconds: number;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetTokenInfo {
  /** Masked address of the account: "ay***@big-matrix.com". */
  email: string;
}

export interface ResetPasswordInput {
  token: string;
  password: string;
}

/** Why an invite link no longer works, in `details.reason` of a `not_found` error. */
export type InviteProblem = "unknown" | "expired" | "used";

export interface Invite {
  name: string;
  email: string;
  roleName: string;
  /** Short entity names: "Solutions", "Lab". */
  entityNames: string[];
  /** Permission level. Admins and Superadmins must set up two-step sign-in. */
  level: Level;
  expiresAt: string;
}

export interface InviteProfile {
  displayName: string;
  phone?: string;
  title?: string;
}

export interface AcceptInviteInput {
  token: string;
  password: string;
  profile: InviteProfile;
}

export interface TwoFactorSetup {
  /** Base32 secret for typing into an authenticator app by hand. */
  secret: string;
  /** otpauth:// URL shown as a QR code. */
  otpauthUrl: string;
}

export interface ConfirmTwoFactorInput {
  code: string;
}

export interface ConfirmTwoFactorResult {
  /** Ten one-time codes, shown once. */
  recoveryCodes: string[];
}

export interface ChangePasswordInput {
  /** Left out right after signing in with a temporary password. */
  current?: string;
  next: string;
}
