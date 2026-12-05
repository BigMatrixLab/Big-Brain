import type { ActivityEmailModeValue, ActivityEmailSettings, EmailBudget, UpdateActivityEmailBody } from "@big-brain/types";
import {
  ACTIVITY_EMAIL_MODES,
  ACTIVITY_EVENT_KEYS,
  DAILY_EMAIL_LIMIT,
  DEFAULT_ACTIVITY_EMAIL_MODE,
  INSTANT_EMAIL_CUTOFF,
  isActivityEvent,
} from "@big-brain/shared";
import type { Http } from "../http";
import { invalid, mockRead, mockWrite, requireLevel } from "../mock/transport";

/** Superadmin activity email: which events email the signed-in Superadmin, and how (docs/07-api, "Activity email"). */
export interface ActivityEmailApi {
  /** Every event with its mode, and today's email use. Superadmin only. */
  settings(): Promise<ActivityEmailSettings>;
  /** Changes some events; returns the new settings. */
  update(body: UpdateActivityEmailBody): Promise<ActivityEmailSettings>;
}

// ---------- HTTP ----------

export function httpActivityEmailApi(http: Http): ActivityEmailApi {
  return {
    settings: () => http.get("/v1/me/activity-email"),
    update: (body) => http.put("/v1/me/activity-email", body),
  };
}

// ---------- Mock ----------

/**
 * The mock says 42 emails went out today. To see the paused state, set
 * `localStorage.setItem("bb.mock.emailsSentToday", "260")` before the page loads
 * (the e2e spec does), or call `setMockEmailsSentToday(260)` in a unit test.
 */
export const MOCK_EMAILS_SENT_KEY = "bb.mock.emailsSentToday";
const BASE_SENT_TODAY = 42;

let sentOverride: number | null = null;
let modes = new Map<string, ActivityEmailModeValue>();

/** Sets (or, with null, clears) the count the mock reports. In memory only. */
export function setMockEmailsSentToday(count: number | null): void {
  sentOverride = count;
}

/** Back to the start: every event Instant, 42 sent. */
export function resetMockActivityEmail(): void {
  sentOverride = null;
  modes = new Map();
}

function storedSent(): number | null {
  const store = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage;
  try {
    const raw = store?.getItem(MOCK_EMAILS_SENT_KEY);
    const value = raw === null || raw === undefined ? NaN : Number(raw);
    return Number.isInteger(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

function budget(): EmailBudget {
  const sentToday = sentOverride ?? storedSent() ?? BASE_SENT_TODAY;
  return { sentToday, limit: DAILY_EMAIL_LIMIT, cutoff: INSTANT_EMAIL_CUTOFF, instantPaused: sentToday >= INSTANT_EMAIL_CUTOFF };
}

function snapshot(): ActivityEmailSettings {
  return {
    events: ACTIVITY_EVENT_KEYS.map((event) => ({ event, mode: modes.get(event) ?? DEFAULT_ACTIVITY_EMAIL_MODE })),
    budget: budget(),
  };
}

export function mockActivityEmailApi(): ActivityEmailApi {
  const guard = () => requireLevel("superadmin", "Only Superadmins get activity emails.");
  return {
    settings: () =>
      mockRead(() => {
        guard();
        return snapshot();
      }),
    update: (body) =>
      mockWrite(() => {
        guard();
        if (!Array.isArray(body?.changes) || body.changes.length === 0) invalid("Choose at least one event to change.");
        for (const change of body.changes) {
          if (!isActivityEvent(change.event)) invalid(`"${change.event}" is not an event you can get email for.`);
          if (!ACTIVITY_EMAIL_MODES.includes(change.mode)) invalid("Choose Instant, Hourly digest, Daily digest or Off.");
        }
        for (const change of body.changes) modes.set(change.event, change.mode);
        return snapshot();
      }),
  };
}
