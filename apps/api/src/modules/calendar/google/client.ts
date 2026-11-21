import type { Env } from "../../../env";
import { sha256Hex } from "../../../lib/crypto";
import type { CalendarItem } from "../items";

/*
 * The few Google endpoints direct sync uses: OAuth token exchange, refresh and revoke,
 * and events in the person's primary calendar. Every call is one subrequest. Tokens are
 * never logged; errors carry the HTTP status and Google's short error code only.
 */

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar.events";
/** The private extended property every Big Brain event carries. Only events with it are ever changed. */
export const TAG = "bigBrain";

/** Google refused the refresh token (revoked, expired after 7 days in Testing, password change): reconnect. */
export class GoogleAuthError extends Error {}

export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function googleError(res: Response, what: string): Promise<GoogleApiError> {
  const body = (await res.json().catch(() => null)) as { error?: string | { status?: string; message?: string } } | null;
  const code = typeof body?.error === "string" ? body.error : (body?.error?.status ?? "");
  return new GoogleApiError(res.status, `Google ${what} answered ${res.status}${code ? ` (${code})` : ""}`);
}

async function tokenRequest(params: Record<string, string>, what: string): Promise<{ access_token: string; refresh_token?: string }> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(params).toString(),
  });
  if (res.status === 400 || res.status === 401) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    if (body?.error === "invalid_grant" || body?.error === "unauthorized_client" || res.status === 401) {
      throw new GoogleAuthError(`Google refused Big Brain's access (${body?.error ?? res.status}). Connect again.`);
    }
    throw new GoogleApiError(res.status, `Google ${what} answered ${res.status}${body?.error ? ` (${body.error})` : ""}`);
  }
  if (!res.ok) throw await googleError(res, what);
  return (await res.json()) as { access_token: string; refresh_token?: string };
}

export async function exchangeCode(env: Env, code: string, verifier: string, redirectUri: string): Promise<{ accessToken: string; refreshToken: string | null }> {
  const data = await tokenRequest(
    {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      client_id: env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
    },
    "sign-in",
  );
  return { accessToken: data.access_token, refreshToken: data.refresh_token ?? null };
}

export async function refreshAccessToken(env: Env, refreshToken: string): Promise<string> {
  const data = await tokenRequest(
    { grant_type: "refresh_token", refresh_token: refreshToken, client_id: env.GOOGLE_OAUTH_CLIENT_ID ?? "", client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET ?? "" },
    "token refresh",
  );
  return data.access_token;
}

/** Best effort: a token Google already dropped answers 400, which is fine. */
export async function revokeToken(token: string): Promise<void> {
  await fetch(GOOGLE_REVOKE_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }).toString() });
}

/** A Google event id for one person's item: stable, so a retried insert can never make a copy. Base32hex-safe. */
export async function googleEventId(userId: string, itemId: string): Promise<string> {
  return `bb${(await sha256Hex(`${userId}:${itemId}`)).slice(0, 40)}`;
}

/** The event resource for an item. Times carry Asia/Dhaka so repeating events keep Dhaka wall time. */
export function googleEventBody(item: CalendarItem, eventId: string): Record<string, unknown> {
  const t = item.timing;
  const times =
    t.type === "timed"
      ? { start: { dateTime: new Date(t.start).toISOString(), timeZone: "Asia/Dhaka" }, end: { dateTime: new Date(t.end).toISOString(), timeZone: "Asia/Dhaka" } }
      : t.type === "allDay"
        ? { start: { date: t.date }, end: { date: new Date(Date.parse(`${t.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) } }
        : {
            start: { dateTime: `${t.start}:00`, timeZone: t.tzid },
            end: { dateTime: `${t.end}:00`, timeZone: t.tzid },
            ...(t.rrule ? { recurrence: [`RRULE:${t.rrule}`] } : {}),
          };
  return {
    id: eventId,
    status: "confirmed",
    summary: item.summary,
    description: item.description,
    ...(item.location ? { location: item.location } : {}),
    ...(item.url && item.url.startsWith("https://") ? { source: { title: "Big Brain", url: item.url } } : {}),
    ...times,
    transparency: t.type === "allDay" ? "transparent" : "opaque",
    reminders: { useDefault: true },
    extendedProperties: { private: { [TAG]: "1", bigBrainId: item.id } },
  };
}

export interface TaggedEvent {
  id: string;
  bigBrainId: string | null;
}

/** Events in the primary calendar, through one access token. */
export class GoogleCalendar {
  constructor(private readonly accessToken: string) {}

  private call(url: string, init: RequestInit = {}): Promise<Response> {
    return fetch(url, { ...init, headers: { authorization: `Bearer ${this.accessToken}`, accept: "application/json", "content-type": "application/json" } });
  }

  /** Inserts with our own id. "exists" when that id is already taken (a retry, or a deleted copy). */
  async insert(body: Record<string, unknown>): Promise<"created" | "exists"> {
    const res = await this.call(GOOGLE_EVENTS_URL, { method: "POST", body: JSON.stringify(body) });
    if (res.status === 409) return "exists";
    if (!res.ok) throw await googleError(res, "event insert");
    return "created";
  }

  /** "gone" when the event no longer exists at all. A deleted (cancelled) copy is restored by the patch. */
  async patch(eventId: string, body: Record<string, unknown>): Promise<"updated" | "gone"> {
    const res = await this.call(`${GOOGLE_EVENTS_URL}/${encodeURIComponent(eventId)}`, { method: "PATCH", body: JSON.stringify(body) });
    if (res.status === 404) return "gone";
    if (!res.ok) throw await googleError(res, "event update");
    return "updated";
  }

  /** Deleting an event that is already gone is fine. */
  async remove(eventId: string): Promise<void> {
    const res = await this.call(`${GOOGLE_EVENTS_URL}/${encodeURIComponent(eventId)}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404 && res.status !== 410) throw await googleError(res, "event delete");
  }

  /** One page of events carrying the Big Brain tag (recurring events as one item). */
  async listTagged(pageToken?: string): Promise<{ items: TaggedEvent[]; nextPageToken: string | null }> {
    const params = new URLSearchParams({ privateExtendedProperty: `${TAG}=1`, maxResults: "250", showDeleted: "false" });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await this.call(`${GOOGLE_EVENTS_URL}?${params.toString()}`);
    if (!res.ok) throw await googleError(res, "event list");
    const data = (await res.json()) as { items?: Array<{ id: string; extendedProperties?: { private?: Record<string, string> } }>; nextPageToken?: string };
    return {
      items: (data.items ?? []).map((e) => ({ id: e.id, bigBrainId: e.extendedProperties?.private?.[TAG] === "1" ? (e.extendedProperties.private.bigBrainId ?? null) : null })),
      nextPageToken: data.nextPageToken ?? null,
    };
  }

  /** The primary calendar's name, which is the account's address (events.list returns it as `summary`). */
  async calendarName(): Promise<string | null> {
    const res = await this.call(`${GOOGLE_EVENTS_URL}?maxResults=1`);
    if (!res.ok) return null;
    const data = (await res.json()) as { summary?: string };
    return data.summary ?? null;
  }
}
