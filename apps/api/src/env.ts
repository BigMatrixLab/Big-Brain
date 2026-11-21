import type { Db } from "@big-brain/db";
import type { SessionRecord, Viewer } from "./common/session";
import type { VoiceDirectory } from "./durable/voice-directory";
import type { VoiceLine } from "./durable/voice-line";
import type { VoiceRoom } from "./durable/voice-room";

/** Worker bindings, vars (wrangler.jsonc) and secrets (.dev.vars / wrangler secret put). */
export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  CONVERSATIONS: DurableObjectNamespace;
  DISPATCHER: DurableObjectNamespace;
  VOICE_ROOMS: DurableObjectNamespace<VoiceRoom>;
  VOICE_LINES: DurableObjectNamespace<VoiceLine>;
  VOICE_DIRECTORY: DurableObjectNamespace<VoiceDirectory>;
  ASSETS: Fetcher;

  /** "development", "test" or "production". */
  ENVIRONMENT: string;
  /** Public origin of the app, such as https://brain.example.com. */
  APP_URL: string;
  /** Next dev server origin, allowed for CORS in development only. */
  DEV_WEB_ORIGIN?: string;
  MAIL_FROM?: string;
  /** Optional: comma-separated addresses or "@domain" entries; when set, only these get email (previews). */
  MAIL_ALLOWLIST?: string;
  PBKDF2_ITERATIONS?: string;

  // Secrets
  AUTH_SECRET: string;
  PASSWORD_PEPPER: string;
  TOTP_ENCRYPTION_KEY: string;
  BREVO_API_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  /** Shared with apps/worker: only the cron Worker may run /api/internal/jobs/*. */
  CRON_SECRET?: string;

  /** Google Calendar sync (docs/12-deployment/google-calendar.md). Off unless the var is "true" and all three secrets are set. */
  GOOGLE_CALENDAR_ENABLED?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  /** Encrypts Google refresh tokens at rest (AES-GCM). */
  CALENDAR_TOKEN_KEY?: string;

  /**
   * Voice rooms on Cloudflare Realtime SFU (docs/12-deployment/voice.md). Off unless the var
   * is "true" and the app id, app token, TURN key id and TURN key token are all set.
   */
  VOICE_ENABLED?: string;
  /** The Realtime SFU app id. Not secret, but set beside the token. */
  REALTIME_APP_ID?: string;
  REALTIME_APP_TOKEN?: string;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
  /** Tests only: a fetch stand-in for rtc.live.cloudflare.com. */
  REALTIME_API_URL?: string;

  /** Development only: a second-step code that always works, for the seeded demo accounts. */
  DEV_FIXED_2FA_CODE?: string;
  /** "1" fills empty chat Durable Objects with the demo conversation history. */
  SEED_DEMO?: string;

  /** Tests only: CREATE statements for the full schema (vitest.config.ts). */
  TEST_SCHEMA?: string[];
}

export interface AppVariables {
  db: Db;
  session: SessionRecord | null;
  viewer: Viewer | null;
}

export type AppEnv = { Bindings: Env; Variables: AppVariables };

export function isDev(env: Env): boolean {
  return env.ENVIRONMENT === "development" || env.ENVIRONMENT === "test";
}
