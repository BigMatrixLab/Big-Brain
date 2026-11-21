# Google Calendar sync: plan

Status: approved, not started (after the Standard redesign). Written 2026-11-21.

Your Big Brain meetings and deadlines appear in your Google Calendar automatically. Two ways in, which can ship one after the other:

1. **Calendar link (subscription feed).** A private link Google Calendar subscribes to. One button, no Google sign-in. Updates reach Google on Google's own schedule, which can take up to about 12 to 24 hours.
2. **Connect Google Calendar (direct sync).** You sign in with Google once; Big Brain writes events into a "Big Brain" calendar in your Google account and updates them within about a minute of any change.

Recommendation: ship the link first (small, free, works for Apple Calendar and Outlook too), then add direct sync for people who need changes to show at once.

## 1. What gets synced

Per person, only what they are allowed to see:

- **Meetings** they organise or are invited to: title, time (Dhaka time zone), place or online link, agenda, organiser. Cancelled meetings show as cancelled (link) or are removed (direct sync).
- **Card deadlines** for cards assigned to them: all-day events on the due date, titled "Due: SCR-42 Export to PDF", linking back to the card. Done cards drop off.
- **Log Book**: the weekly deadline, Thursday 11:59 PM Dhaka, as a reminder event (a setting, on by default).
- **Optional, per person:** deadlines of every card in projects they lead (a switch, off by default).
- Nothing from Finance, salaries or documents.

Each person picks the items in **Settings > Calendar**.

## 2. Option 1: calendar link (recommended first)

**How it works**

- Settings > Calendar shows **Add to Google Calendar**. It opens Google Calendar's "add calendar from URL" screen with the link filled in, using the `calendar.google.com/calendar/r?cid=webcal://...` form. That form is unofficial but widely used.
- Below it: **Copy link** for Apple Calendar, Outlook or anything else, and **Reset link**, which makes the old link stop working.
- The link is `https://<site>/api/v1/calendar/<secret>.ics`. The secret is a long random token tied to one person; anyone with the link can read that person's synced items, so it is shown once with a warning and can be reset any time.
- The API builds the feed on request from D1: one query for meetings, one for cards, and the result is cached for 10 minutes. This is well inside the 10 ms CPU and 50 query limits.
- Each event has a stable ID, so updates replace the old event in the calendar instead of duplicating it.

**Limits**

- Google refreshes subscribed calendars on its own schedule. Google does not document it; reports range from a few hours to about 24 hours, and it cannot be forced. A meeting moved this morning may show the old time in Google until the next refresh. Big Brain stays the source of truth.
- Read-only: editing the event in Google does not change Big Brain.

**Cost and size:** free. About 2 days, reusing the meeting `.ics` builder that already exists (`apps/web/src/modules/meetings/lib/ics.ts`), moved to `packages/shared` so the API can use it too.

## 3. Option 2: Connect Google Calendar (direct sync)

**How it works**

- Settings > Calendar shows **Connect Google Calendar**. You sign in with Google and approve access; Big Brain adds events to your main Google calendar and only ever changes the events it created (each carries a private Big Brain tag).
- When a meeting or card due date changes, Big Brain puts a job on the existing outbox, and the Dispatcher (already used for email) calls the Google Calendar API in the background. Changes show within about a minute. The cron Worker does a full re-sync once a night to repair any drift.
- **Disconnect** deletes every event Big Brain added to your calendar and revokes its access.
- One-way: Big Brain to Google. Edits made in Google are not copied back.

**What it needs**

- A Google Cloud project (free) with an OAuth consent screen and a client ID and secret, stored as Worker secrets.
- Refresh tokens stored encrypted in D1 (AES-GCM with a Worker secret key), never logged, removed on disconnect or deactivation. Connecting and disconnecting write to the audit log.
- Google's rules for apps that read or write calendars:
  - While the consent screen is in "Testing", only listed test users can connect, and their access stops working after 7 days.
  - For everyone to connect and stay connected, the app must be published "In production". Calendar access is a sensitive permission, so Google asks for app verification (a privacy policy page, a home page on a domain you own, and a short review). Until verified, people see an "unverified app" warning and the number of users is capped.
  - These are community reports plus Google's published policy; confirm the current rules in the Google Cloud console when setting it up.
- A domain you own for the privacy policy and the OAuth redirect. The current `workers.dev` address works for testing but is not accepted for verification, so this fits with the DNS setup you planned for email.

**Cost and size:** free (Google Calendar API has no charge at this volume). About 5 days, plus Google's verification wait, which is outside our control.

## 4. Where it shows in the app

- **Settings > Calendar:** the two options, the item switches, the link's state (last fetched by Google, if known) and the connection state (connected as name@gmail.com, last synced).
- **Meetings page and the project Meetings tab:** a small "Sync to Google Calendar" link that opens Settings > Calendar. The existing per-meeting "Add to calendar" download stays.
- Both themes, through the shared components. In Standard this follows the approved redesign.

## 5. Security and privacy

- The feed link is a bearer secret: long random token, hashed in D1, resettable, rate limited, and it reveals nothing about other people.
- Only items the person can already see in Big Brain are ever synced; permission checks run when the feed is built and when sync jobs run.
- Deactivating an account kills its feed link and disconnects Google.

## 6. Testing

- Unit tests: the feed builder (time zones, all-day deadlines, cancelled meetings, escaping, folding, stable IDs).
- API tests: feed access with a valid, reset and unknown token; permission tests for Member, Admin and Superadmin; a card in a project the person left must not appear.
- Direct sync: the Google API mocked; create, update, cancel, disconnect, token refresh failure.
- Manual: subscribe in Google Calendar, Apple Calendar and Outlook; connect a test Google account.

## 7. Phases

| Phase | What ships | Estimate |
|---|---|---|
| 1 | Calendar link with "Add to Google Calendar", copy and reset, Settings > Calendar | 2 days |
| 2 | Connect Google Calendar (direct sync), in Testing mode for your own account first | 4 days |
| 3 | Google verification and opening direct sync to everyone | 1 day of work, plus Google's review time |

## 8. Decisions (made 2026-11-21)

1. Decided: ship the link first, then direct sync.
2. Decided: by default your meetings, your card deadlines and the Log Book deadline sync; all deadlines in projects you lead is off.
3. Decided: direct sync writes to your **main** Google calendar, not a separate one. Every event Big Brain creates carries a private Big Brain tag (an extended property with the Big Brain event ID), so Big Brain only ever updates or deletes its own events, and Disconnect removes all of them from your calendar.
4. Decided: build after the Standard redesign and before voice.
5. Decided: a public privacy policy page now (`/privacy/`); the domain comes later, and Google verification waits for it.
