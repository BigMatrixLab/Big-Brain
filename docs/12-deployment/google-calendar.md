# Turning on Google Calendar sync (owner setup)

The calendar link in Settings > Calendar works without any of this. These steps turn on **Connect Google Calendar** (direct sync). Until they are done, Settings shows Connect as "Not set up". Decision: [0015](../17-decisions/0015-calendar-sync.md).

Google's consoles change; check the current wording when you follow these steps.

## 1. Google Cloud project and the Calendar API

1. Go to https://console.cloud.google.com and create a project (for example "Big Brain").
2. APIs & Services > Library: search for **Google Calendar API** and click **Enable**.

## 2. OAuth consent screen

1. APIs & Services > OAuth consent screen (in newer consoles: Google Auth Platform > Branding and Audience).
2. User type: **External**. Publishing status: leave it in **Testing** for now.
3. App name "Big Brain", support email, developer contact email.
4. Privacy policy URL: `https://<site>/privacy/` (today `https://big-brain.mkhanmisbah007.workers.dev/privacy/`).
5. Scopes (Data access): add `https://www.googleapis.com/auth/calendar.events` only.
6. Test users: add the Google accounts that may connect while in Testing (yours first).

## 3. OAuth client

1. APIs & Services > Credentials > Create credentials > **OAuth client ID**.
2. Application type: **Web application**.
3. Authorised redirect URI: `https://<site>/api/v1/calendar/google/callback`. For local testing also add `http://localhost:8787/api/v1/calendar/google/callback`.
4. Copy the client ID and client secret. Do not commit them anywhere.

## 4. Worker secrets

In `apps/api`:

```sh
npx wrangler secret put GOOGLE_OAUTH_CLIENT_ID
npx wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET
npx wrangler secret put CALENDAR_TOKEN_KEY
```

`CALENDAR_TOKEN_KEY` encrypts the stored Google refresh tokens. Use a long random value (for example `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`) and keep it: changing it makes everyone reconnect. Alternatively put the three lines in `apps/api/.prod.vars` and run `npx tsx scripts/prod-setup.ts secrets`.

For local testing put the same three names in `apps/api/.dev.vars` and add `GOOGLE_CALENDAR_ENABLED=true` there.

## 5. Flip the flag and deploy

1. In `apps/api/deploy.config.json` set `"googleCalendarEnabled": true`.
2. Deploy as usual (`pnpm deploy:live`). The deploy passes `GOOGLE_CALENDAR_ENABLED=true` to the Worker.
3. Make sure the D1 migration `0004_calendar_sync` was applied (the deploy does it) and the cron Worker is deployed (`pnpm deploy:live -- --worker`) for the nightly re-sync at 00:00 Dhaka.
4. Settings > Calendar > Connect Google Calendar, sign in with a test user, approve. Your meetings and deadlines appear in your main Google calendar within about a minute.

## Limits while in Testing

- Only the test users from step 2 can connect.
- Google ends a Testing app's access after **7 days**. Settings then shows "Needs reconnecting"; Connect again fixes it for another 7 days.
- People see Google's "unverified app" screen.

## Going to Production (verification)

Calendar access is a sensitive scope, so Google asks for verification before anyone outside the test users can connect and stay connected. It needs a home page and privacy policy on a **domain you own** (the `workers.dev` address is not accepted), domain ownership proven in Google Search Console, and a short review that can take days to weeks. Do this after the custom domain is set up (the same DNS work planned for email), then update the redirect URI and privacy policy URL to the new domain and click **Publish app**.

## Turning it off

Set `"googleCalendarEnabled": false` and deploy. Connect is disabled again and no sync jobs run; events already in people's calendars stay until they disconnect (Disconnect still clears the connection, but cannot delete events while sync is off).
