import { hmacSign, hmacVerify } from "../../lib/crypto";
import { CREDENTIAL_TTL_S } from "./realtime";

/*
 * Room socket tokens: short-lived (10 minutes) and bound to one person, device
 * and room. "<expires>.<signature>", signed with AUTH_SECRET. The socket route
 * also checks the session cookie, so a leaked token alone opens nothing.
 */

function message(roomId: string, userId: string, deviceId: string, expires: number): string {
  return `voice-socket:${roomId}:${userId}:${deviceId}:${expires}`;
}

export async function signSocketToken(secret: string, roomId: string, userId: string, deviceId: string, now = Date.now()): Promise<string> {
  const expires = now + CREDENTIAL_TTL_S * 1000;
  return `${expires}.${await hmacSign(secret, message(roomId, userId, deviceId, expires))}`;
}

export async function verifySocketToken(secret: string, token: string, roomId: string, userId: string, deviceId: string, now = Date.now()): Promise<boolean> {
  const [rawExpires, signature] = token.split(".");
  const expires = Number(rawExpires);
  if (!signature || !Number.isFinite(expires) || expires < now) return false;
  return hmacVerify(secret, message(roomId, userId, deviceId, expires), signature);
}
