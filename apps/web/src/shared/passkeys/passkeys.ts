import type { PasskeyAssertion, PasskeyCreationOptions, PasskeyRegistration, PasskeySignInOptions } from "@big-brain/types";

// The browser's side of passkeys (WebAuthn). The API sends and receives base64url; the browser wants bytes.

export function toBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function toBase64Url(buffer: ArrayBuffer): string {
  let binary = "";
  for (const b of new Uint8Array(buffer)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential === "function";
}

/** Whether the browser can offer passkeys in the email field's suggestions. */
export async function passkeyAutofillSupported(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  return (await window.PublicKeyCredential.isConditionalMediationAvailable?.().catch(() => false)) ?? false;
}

/** The person closed the window, or it timed out. Browsers do not say which. */
export function wasCancelled(error: unknown): boolean {
  return error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "AbortError");
}

/** Making a passkey failed because this device has one for the account. */
export function alreadyAdded(error: unknown): boolean {
  return error instanceof DOMException && error.name === "InvalidStateError";
}

export async function createPasskey(options: PasskeyCreationOptions): Promise<PasskeyRegistration> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: toBytes(options.challenge),
      rp: { id: options.rpId, name: options.rpName },
      user: { ...options.user, id: toBytes(options.user.id) },
      pubKeyCredParams: options.algorithms.map((alg) => ({ type: "public-key" as const, alg })),
      excludeCredentials: options.exclude.map((c) => ({ type: "public-key" as const, id: toBytes(c.id), transports: c.transports as AuthenticatorTransport[] })),
      // Kept on the device, so signing in needs no email; and unlocked each time, so it counts as two factors.
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      attestation: "none",
      timeout: 5 * 60_000,
    },
  })) as PublicKeyCredential | null;
  const response = credential?.response as AuthenticatorAttestationResponse | undefined;
  const publicKey = response?.getPublicKey?.();
  if (!credential || !response || !publicKey) throw new Error("This browser could not make a passkey. Update it, or try another browser.");
  return {
    id: toBase64Url(credential.rawId),
    publicKey: toBase64Url(publicKey),
    algorithm: response.getPublicKeyAlgorithm(),
    authenticatorData: toBase64Url(response.getAuthenticatorData()),
    clientDataJSON: toBase64Url(response.clientDataJSON),
    transports: response.getTransports?.() ?? [],
  };
}

/** `autofill` waits quietly for a pick from the email field's suggestions; otherwise the browser's window opens. */
export async function askForPasskey(options: PasskeySignInOptions, mode: { autofill: boolean; signal?: AbortSignal }): Promise<PasskeyAssertion> {
  const credential = (await navigator.credentials.get({
    publicKey: { challenge: toBytes(options.challenge), rpId: options.rpId, userVerification: "required", timeout: 5 * 60_000 },
    mediation: mode.autofill ? "conditional" : "optional",
    signal: mode.signal,
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("No passkey was chosen.");
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: toBase64Url(credential.rawId),
    authenticatorData: toBase64Url(response.authenticatorData),
    clientDataJSON: toBase64Url(response.clientDataJSON),
    signature: toBase64Url(response.signature),
    userHandle: response.userHandle?.byteLength ? toBase64Url(response.userHandle) : null,
  };
}
