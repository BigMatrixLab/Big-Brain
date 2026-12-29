import { base64UrlToBytes, bytesToBase64Url, hmacSign, hmacVerify, randomToken, sha256Hex } from "./crypto";

/*
 * The parts of WebAuthn the app needs, on Web Crypto only (decision 0023). Attestation is not asked for: we do not
 * care which brand of device made a passkey, only that the same key signs later. So registration needs no CBOR: the
 * browser hands over the public key as SPKI.
 */

/** ES256 (nearly every device) and RS256 (older Windows Hello). */
export const ALGORITHMS = [-7, -257] as const;
export const CHALLENGE_TTL_MS = 10 * 60_000;

const FLAG_PRESENT = 0x01;
const FLAG_VERIFIED = 0x04;
const FLAG_SYNCABLE = 0x08;
const FLAG_HAS_CREDENTIAL = 0x40;

/** Something in the browser's answer is not right. The reason is for tests; people get one general message. */
export class WebAuthnError extends Error {}

const refuse = (reason: string): never => {
  throw new WebAuthnError(reason);
};

export interface RelyingParty {
  id: string;
  origins: string[];
}

// ---------- Challenges ----------

/**
 * Signed instead of stored, so asking for one writes nothing (the sign-in page asks before anyone has signed in).
 * `purpose` ties it to one use, such as adding a passkey to one account. Single use is up to the caller.
 */
export async function newChallenge(secret: string, purpose: string): Promise<string> {
  const body = `${randomToken(24)}.${Date.now() + CHALLENGE_TTL_MS}`;
  const token = `${body}.${await hmacSign(secret, `passkey:${purpose}:${body}`)}`;
  return bytesToBase64Url(new TextEncoder().encode(token));
}

async function checkChallenge(secret: string, purpose: string, challenge: string): Promise<{ hash: string; expiresAt: number }> {
  const [nonce, exp, signature] = new TextDecoder().decode(base64UrlToBytes(challenge)).split(".");
  if (!nonce || !exp || !signature) return refuse("challenge");
  if (!(await hmacVerify(secret, `passkey:${purpose}:${nonce}.${exp}`, signature))) refuse("challenge");
  if (Number(exp) < Date.now()) refuse("expired");
  return { hash: await sha256Hex(nonce), expiresAt: Number(exp) };
}

// ---------- What the browser and the device signed ----------

interface ClientData {
  type?: unknown;
  challenge?: unknown;
  origin?: unknown;
  crossOrigin?: unknown;
}

function readClientData(encoded: string, type: "webauthn.create" | "webauthn.get", rp: RelyingParty): string {
  const data = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encoded))) as ClientData;
  if (data.type !== type) refuse("type");
  if (typeof data.origin !== "string" || !rp.origins.includes(data.origin)) refuse("origin");
  if (data.crossOrigin === true) refuse("cross origin");
  return typeof data.challenge === "string" ? data.challenge : refuse("challenge");
}

interface AuthenticatorData {
  signCount: number;
  synced: boolean;
  /** While registering: which authenticator, and the new credential's id. */
  credential: { aaguid: string; id: string } | null;
}

async function readAuthenticatorData(bytes: Uint8Array, rp: RelyingParty): Promise<AuthenticatorData> {
  if (bytes.length < 37) refuse("authenticator data");
  const hex = (from: number, to: number) => Array.from(bytes.subarray(from, to), (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex(0, 32) !== (await sha256Hex(rp.id))) refuse("relying party");
  const flags = bytes[32]!;
  if (!(flags & FLAG_PRESENT)) refuse("presence");
  // The fingerprint, face or PIN was checked. This is what lets a passkey stand in for password and 2FA.
  if (!(flags & FLAG_VERIFIED)) refuse("verification");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let credential: AuthenticatorData["credential"] = null;
  if (flags & FLAG_HAS_CREDENTIAL) {
    if (bytes.length < 55) refuse("authenticator data");
    const length = view.getUint16(53);
    if (length === 0 || bytes.length < 55 + length) refuse("authenticator data");
    credential = { aaguid: hex(37, 53), id: bytesToBase64Url(bytes.subarray(55, 55 + length)) };
  }
  return { signCount: view.getUint32(33), synced: (flags & FLAG_SYNCABLE) !== 0, credential };
}

// ---------- Keys and signatures ----------

function importPublicKey(spki: string, algorithm: number): Promise<CryptoKey> {
  const params =
    algorithm === -7 ? { name: "ECDSA", namedCurve: "P-256" } : algorithm === -257 ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } : refuse("algorithm");
  return crypto.subtle.importKey("spki", base64UrlToBytes(spki), params, false, ["verify"]);
}

/** Devices send ECDSA signatures as DER (two integers); Web Crypto wants them as 64 plain bytes. */
export function derToRaw(der: Uint8Array): Uint8Array {
  const raw = new Uint8Array(64);
  // P-256 signatures are at most 72 bytes, so every length fits in one byte.
  if (der[0] !== 0x30 || der[1] !== der.length - 2) refuse("signature");
  let at = 2;
  for (const end of [32, 64]) {
    const length = der[at + 1] ?? 0;
    if (der[at] !== 0x02 || length === 0 || at + 2 + length > der.length) refuse("signature");
    let value = der.subarray(at + 2, at + 2 + length);
    while (value.length > 32 && value[0] === 0) value = value.subarray(1);
    if (value.length > 32) refuse("signature");
    raw.set(value, end - value.length);
    at += 2 + length;
  }
  if (at !== der.length) refuse("signature");
  return raw;
}

// ---------- The two ceremonies ----------

/** Turns malformed input (bad JSON, base64 or key bytes) into the same refusal as a failed check. */
async function checked<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof WebAuthnError) throw error;
    throw new WebAuthnError("malformed");
  }
}

export interface UsedChallenge {
  hash: string;
  expiresAt: number;
}

export function verifyRegistration(
  input: { id: string; publicKey: string; algorithm: number; authenticatorData: string; clientDataJSON: string },
  rp: RelyingParty,
  secret: string,
  purpose: string,
): Promise<{ challenge: UsedChallenge; signCount: number; synced: boolean; aaguid: string }> {
  return checked(async () => {
    const challenge = await checkChallenge(secret, purpose, readClientData(input.clientDataJSON, "webauthn.create", rp));
    const data = await readAuthenticatorData(base64UrlToBytes(input.authenticatorData), rp);
    if (!data.credential || data.credential.id !== input.id) return refuse("credential");
    await importPublicKey(input.publicKey, input.algorithm);
    return { challenge, signCount: data.signCount, synced: data.synced, aaguid: data.credential.aaguid };
  });
}

export function verifyAssertion(
  input: { authenticatorData: string; clientDataJSON: string; signature: string },
  key: { publicKey: string; algorithm: number; signCount: number },
  rp: RelyingParty,
  secret: string,
  purpose: string,
): Promise<{ challenge: UsedChallenge; signCount: number }> {
  return checked(async () => {
    const challenge = await checkChallenge(secret, purpose, readClientData(input.clientDataJSON, "webauthn.get", rp));
    const authenticatorData = base64UrlToBytes(input.authenticatorData);
    const data = await readAuthenticatorData(authenticatorData, rp);
    const clientHash = new Uint8Array(await crypto.subtle.digest("SHA-256", base64UrlToBytes(input.clientDataJSON)));
    const signed = new Uint8Array(authenticatorData.length + clientHash.length);
    signed.set(authenticatorData);
    signed.set(clientHash, authenticatorData.length);
    const sent = base64UrlToBytes(input.signature);
    const ec = key.algorithm === -7;
    const ok = await crypto.subtle.verify(ec ? { name: "ECDSA", hash: "SHA-256" } : "RSASSA-PKCS1-v1_5", await importPublicKey(key.publicKey, key.algorithm), ec ? derToRaw(sent) : sent, signed);
    if (!ok) refuse("signature");
    // Synced passkeys always say 0. A counter that does not go up means the key was copied out of its device.
    if ((data.signCount > 0 || key.signCount > 0) && data.signCount <= key.signCount) refuse("counter");
    return { challenge, signCount: data.signCount };
  });
}
