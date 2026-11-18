import type { TwoFactorMethod } from "@big-brain/types";

/**
 * What the second-step page needs from the first: the email (to say where
 * codes go) and the methods the person has. No passwords or codes are kept.
 * Lives in sessionStorage, so it ends with the tab.
 */
export interface PendingSignIn {
  email: string;
  methods: TwoFactorMethod[];
}

const KEY = "bb.signIn.pending";

export function savePendingSignIn(pending: PendingSignIn): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    // Blocked storage: the verify page asks the person to sign in again.
  }
}

export function readPendingSignIn(): PendingSignIn | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSignIn>;
    if (typeof parsed.email !== "string" || !Array.isArray(parsed.methods)) return null;
    const methods = parsed.methods.filter((m): m is TwoFactorMethod => m === "app" || m === "email");
    return { email: parsed.email, methods: methods.length ? methods : ["app"] };
  } catch {
    return null;
  }
}

export function clearPendingSignIn(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
