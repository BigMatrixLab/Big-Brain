import { randomBytes, sha256Hex } from "./crypto";

// Recovery codes: ten single-use codes like "K7QD-M2XW", stored only as SHA-256 hashes.

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(8);
    const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
  });
}

/** Case and dash insensitive: "abcd efgh" matches "ABCD-EFGH". */
export function hashRecoveryCode(code: string): Promise<string> {
  return sha256Hex(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));
}
