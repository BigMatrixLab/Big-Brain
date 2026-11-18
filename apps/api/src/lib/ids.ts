import { bytesToHex, randomBytes } from "./crypto";

/**
 * A random, time-sortable id (UUIDv7 layout, no dashes) with a readable prefix:
 * newId("usr") -> "usr_0193f2c4a1b27c3e9d8f0a1b2c3d4e5f". Never sequential.
 */
export function newId(prefix: string, now = Date.now()): string {
  const bytes = randomBytes(16);
  const ts = BigInt(now);
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return `${prefix}_${bytesToHex(bytes)}`;
}
