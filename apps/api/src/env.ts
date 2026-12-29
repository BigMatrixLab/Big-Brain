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
  /** The web app's static build. Absent on an API-only Worker (decision 0019). */
  ASSETS?: Fetcher;

  /** "development", "test" or "production". */
  ENVIRONMENT: string;
  /** Public origin of the app, such as https://brain.example.com. */
  APP_URL: string;
  /** Next dev server origin, allowed for CORS in development only. */
  DEV_WEB_ORIGIN?: string;
  MAIL_FROM?: string;
  PBKDF2_ITERATIONS?: string;

  // Secrets
  AUTH_SECRET: string;
  PASSWORD_PEPPER: string;
  TOTP_ENCRYPTION_KEY: string;
  /** GIF library key (giphy.com/developers). Unset: the GIF tab says it is not set up. */
  GIPHY_API_KEY?: string;
  /** OpenRouter key for the writing helper. Unset: the helper says it is not set up. */
  OPENROUTER_API_KEY?: string;
  /** Fine-grained GitHub token, Metadata read-only, for the Git Organizer. Unset: it says it is not set up. */
  GITHUB_TOKEN?: string;
  /** The GitHub organization to list. Unset: BigMatrixLab. */
  GITHUB_ORG?: string;
  /** Comma separated OpenRouter model ids to try in order. Unset: the built-in free list. */
  AI_MODELS?: string;
  /** Set to "off" to turn link previews off for everyone. */
  LINK_PREVIEWS?: string;
  BREVO_API_KEY?: string;
  /** Cloudflare Turnstile for the public guest join call: both set turns the check on. */
  TURNSTILE_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  /** Mailtrap sending API token. Used instead of Brevo when set. */
  MAILTRAP_API_KEY?: string;
  /** Shared with the web app's proxy Worker on the other account (decision 0019). Unset: no proxy check. */
  PROXY_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  /** Shared with apps/worker: only the cron Worker may run /api/internal/jobs/*. */
  CRON_SECRET?: string;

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
  /** True when the request came through the web app's proxy Worker (common/proxy.ts). */
  proxied?: boolean;
}

export type AppEnv = { Bindings: Env; Variables: AppVariables };

export function isDev(env: Env): boolean {
  return env.ENVIRONMENT === "development" || env.ENVIRONMENT === "test";
}
