import { base64UrlToBytes, bytesToBase64Url, randomBytes, safeEqual } from "./crypto";

/*
 * Password hashing on the free Workers plan (decision 0003): PBKDF2-SHA256 through
 * Web Crypto, a per-user salt and a secret pepper. The stored string records the
 * algorithm and iteration count, so hashes can be upgraded later:
 *   pbkdf2-sha256$<iterations>$<salt>$<hash>
 */

const encoder = new TextEncoder();
const ALGORITHM = "pbkdf2-sha256";
export const DEFAULT_ITERATIONS = 20_000;

async function derive(password: string, pepper: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  // The pepper keys an HMAC of the password, so a database leak alone is not enough to test guesses.
  const pepperKey = await crypto.subtle.importKey("raw", encoder.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const peppered = await crypto.subtle.sign("HMAC", pepperKey, encoder.encode(password));
  const key = await crypto.subtle.importKey("raw", peppered, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string, pepper: string, iterations = DEFAULT_ITERATIONS): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, pepper, salt, iterations);
  return `${ALGORITHM}$${iterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(hash)}`;
}

export async function verifyPassword(password: string, stored: string, pepper: string): Promise<boolean> {
  const [algorithm, iter, salt, hash] = stored.split("$");
  if (algorithm !== ALGORITHM || !iter || !salt || !hash) return false;
  const derived = await derive(password, pepper, base64UrlToBytes(salt), Number(iter));
  return safeEqual(bytesToBase64Url(derived), hash);
}

/** True when the stored hash uses fewer iterations than configured, so it should be re-hashed. */
export function needsRehash(stored: string, iterations: number): boolean {
  const iter = Number(stored.split("$")[1]);
  return !Number.isFinite(iter) || iter < iterations;
}

const COMMON = new Set([
  "password1234", "123456789012", "qwertyuiop12", "passwordpassword", "iloveyou1234", "letmein12345",
  "welcome12345", "admin1234567", "bangladesh123", "dhaka1234567", "abc123456789", "000000000000",
  "111111111111", "123123123123", "password123!", "qwerty123456",
]);

/** Field message for a new password, or null when it is acceptable (min 12, not common). */
export function passwordProblem(password: string): string | null {
  if (password.length < 12) return "Use at least 12 characters.";
  if (COMMON.has(password.toLowerCase())) return "This password is too common. Choose another.";
  return null;
}
