# 0015. Calendar sync: a secret feed link, then direct sync into the main Google calendar

- **Status:** Accepted. Google verification for direct sync waits for the owner's domain.
- **Date:** 2026-11-21

## Context

People want their Big Brain meetings and deadlines in Google Calendar (`docs/01-product/google-calendar-sync-plan.md`, section 8). Two ways exist. A subscription feed needs no Google sign-in and works with Apple Calendar and Outlook too, but Google refreshes it on its own schedule (hours, up to about a day). Direct sync through the Google Calendar API shows changes within a minute but needs a Google Cloud project, OAuth consent, stored refresh tokens and, for everyone to use it, Google's app verification, which needs a domain the owner controls. Everything runs on the free Workers plan: 10 ms CPU and 50 subrequests per invocation.

## Decision

- **The calendar link ships first.** `GET /api/v1/calendar/<secret>.ics` is public; the secret is a bearer token: 256 random bits, stored only as its SHA-256 hash, shown once when made, resettable (the old one stops working at once), cleared on deactivation, rate limited per IP, and it reveals only its owner's items. The feed is built from D1 on request and cached for 10 minutes.
- **Direct sync is built but off** until the owner sets `GOOGLE_CALENDAR_ENABLED=true` and the secrets `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` and `CALENDAR_TOKEN_KEY`. OAuth uses the authorization code flow with PKCE and state, scope `calendar.events` only. Refresh tokens are AES-GCM encrypted with `CALENDAR_TOKEN_KEY` and never logged.
- **Events go into the person's main Google calendar, not a separate one.** Every event Big Brain writes carries a private extended property (`bigBrain=1`, `bigBrainId=<item>`) and an id derived from the person and the item. Big Brain only ever inserts, updates or deletes events it created, and Disconnect deletes every event carrying the tag, then revokes the token.
- **Request handlers only queue.** Meeting and card changes, switch changes and a nightly `calendar-resync` put `calendar` rows in the outbox; the Dispatcher Durable Object calls Google, at most 20 calls per job and 2 jobs per run, and a job that runs out of budget continues on the next run.
- Both ways send only what the person can already see: meetings they organise or are invited to, cards assigned to them in projects they still belong to, the Log Book deadline (not for people exempt from it), and, if they choose, deadlines in projects they lead. Nothing from Finance, salaries or Documents.

## Consequences

- The link works today for everyone, with Google's refresh delay. Anyone who gets a link can read that person's items until it is reset, so the UI warns and makes reset one step.
- Direct sync stays in Google's Testing mode until the owner has a domain: only listed test users can connect and their access ends after 7 days, which shows in Settings as "Needs reconnecting". Verification (privacy policy at `/privacy/`, a home page on the owner's domain, a short review) is needed before everyone can use it.
- Writing to the main calendar means a bug could touch people's own events; the tag check, the derived ids and the tag filter on Disconnect are the guard, and the tests cover that only tagged events are deleted.
- `calendar_google_events` rows are bookkeeping that mirror Google, so they are deleted with their events instead of being soft-deleted.
