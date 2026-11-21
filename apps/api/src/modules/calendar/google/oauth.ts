import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../../../env";
import { bytesToBase64Url, decryptString, encryptString, randomToken, safeEqual } from "../../../lib/crypto";
import { GOOGLE_AUTH_URL, GOOGLE_SCOPE } from "./client";

/*
 * OAuth 2 authorization code flow with PKCE (S256) and a state value. The verifier,
 * state and person travel in an encrypted, HttpOnly cookie scoped to the callback, so
 * nothing about a half-finished sign-in is stored in D1. It lasts 10 minutes.
 */

const COOKIE = "bb_gcal";
const COOKIE_PATH = "/api/v1/calendar/google";
const TTL_MS = 10 * 60 * 1000;

interface Pending {
  state: string;
  verifier: string;
  userId: string;
  exp: number;
}

export function callbackUrl(origin: string): string {
  return `${origin}/api/v1/calendar/google/callback`;
}

async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return bytesToBase64Url(new Uint8Array(digest));
}

/** Google's consent screen address, and the cookie that the callback checks. */
export async function startGoogleSignIn(c: Context<AppEnv>, userId: string, origin: string): Promise<string> {
  const pending: Pending = { state: randomToken(24), verifier: randomToken(48), userId, exp: Date.now() + TTL_MS };
  setCookie(c, COOKIE, await encryptString(c.env.AUTH_SECRET, JSON.stringify(pending)), {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: COOKIE_PATH,
    maxAge: TTL_MS / 1000,
  });
  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
    redirect_uri: callbackUrl(origin),
    response_type: "code",
    scope: GOOGLE_SCOPE,
    access_type: "offline",
    // Always ask, so Google always returns a refresh token (also after a reconnect).
    prompt: "consent",
    include_granted_scopes: "true",
    state: pending.state,
    code_challenge: await challengeOf(pending.verifier),
    code_challenge_method: "S256",
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/** The verifier for this callback, or null when the cookie is missing, expired or for someone else. */
export async function finishGoogleSignIn(c: Context<AppEnv>, state: string, userId: string): Promise<string | null> {
  const raw = getCookie(c, COOKIE);
  deleteCookie(c, COOKIE, { path: COOKIE_PATH, secure: true });
  if (!raw) return null;
  try {
    const pending = JSON.parse(await decryptString(c.env.AUTH_SECRET, raw)) as Pending;
    if (pending.exp < Date.now() || pending.userId !== userId || !safeEqual(pending.state, state)) return null;
    return pending.verifier;
  } catch {
    return null;
  }
}
