// Passkeys (docs/07-api, "Passkeys"). Binary fields travel as base64url.

export const MAX_PASSKEYS = 10;

/** One passkey on an account, as its owner sees it. */
export interface Passkey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** Kept by a password manager and available on the person's other devices, not only this one. */
  synced: boolean;
}

/** What the browser needs to make a passkey. */
export interface PasskeyCreationOptions {
  challenge: string;
  rpId: string;
  rpName: string;
  user: { id: string; name: string; displayName: string };
  /** COSE ids the server can check, preferred first. */
  algorithms: number[];
  /** Already on the account, so the same device is not added twice. */
  exclude: { id: string; transports: string[] }[];
}

export interface PasskeyRegistration {
  id: string;
  /** SPKI. */
  publicKey: string;
  algorithm: number;
  authenticatorData: string;
  clientDataJSON: string;
  transports: string[];
}

export interface PasskeySignInOptions {
  challenge: string;
  rpId: string;
}

export interface PasskeyAssertion {
  id: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  userHandle: string | null;
}
