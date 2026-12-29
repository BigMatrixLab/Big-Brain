# Architecture

Big Brain runs entirely on Cloudflare's free plan. It is deployed as two Workers: the main Worker serves the web app and the API from one domain, and a second Worker runs scheduled jobs. Chat runs in Durable Objects. Decisions behind this are in [`docs/17-decisions`](../17-decisions/README.md).

## Overview

```mermaid
flowchart LR
  subgraph Browser
    WEB[Web app<br/>Next.js static export<br/>PWA + service worker]
    PDF[PDF renderer<br/>in browser]
  end

  subgraph Cloudflare
    subgraph MAIN[Main Worker: apps/api]
      ASSETS[Static assets<br/>apps/web build]
      API[Hono API<br/>/api/v1/*]
      WS[WebSocket entry<br/>/ws/conversations/:id]
    end
    CONV[(Conversation<br/>Durable Objects<br/>one per channel or DM)]
    DISP[(Dispatcher<br/>Durable Object<br/>email + push outbox)]
    D1[(D1<br/>main database)]
    R2[(R2<br/>files)]
    CRON[Cron Worker<br/>apps/worker]
  end

  BREVO[Brevo<br/>email]
  PUSH[Browser push<br/>services]

  WEB -->|HTTPS, same origin| ASSETS
  WEB -->|HTTPS JSON| API
  WEB -->|WebSocket| WS
  WS --> CONV
  API --> D1
  API -->|signed URLs| R2
  WEB -->|upload and download<br/>with signed URL| R2
  PDF -->|upload issued PDF| R2
  API --> CONV
  API --> DISP
  CONV --> DISP
  CRON --> D1
  CRON --> DISP
  DISP --> BREVO
  DISP --> PUSH
```

## Deployables

| App | What it is | Serves |
| --- | --- | --- |
| `apps/web` | Next.js static export | Built into static files that the main Worker serves as static assets. Not deployed on its own. |
| `apps/api` | Main Worker (Hono) | `/api/v1/*` JSON API, `/ws/*` WebSockets, everything else from static assets. Also defines the Durable Object classes. |
| `apps/worker` | Cron Worker | Scheduled jobs only. Talks to the main Worker's Durable Objects through bindings. |

Serving the app and the API from one domain means no CORS and simple `SameSite` session cookies. Static asset requests do not run Worker code, so they cost no CPU.

## Request flow

1. The browser calls `/api/v1/...` with the session cookie.
2. Middleware loads the session from D1, checks the account is active, and attaches the user, permission level and role.
3. The route checks permission level and, for project data, project membership.
4. The handler reads and writes D1 through Drizzle. Writes that belong together go in one `db.batch()`, which D1 runs as a single transaction, including history rows and audit log rows.
5. Side effects (emails, pushes) are written to the outbox and handed to the Dispatcher Durable Object, so the request never waits on Brevo or push services.

## Chat flow

1. The browser opens `GET /ws/conversations/:id`. The main Worker checks the session and membership, then forwards the connection to that conversation's Durable Object.
2. The Durable Object keeps the open WebSockets (with hibernation, so idle connections cost nothing), stores each message in its SQLite storage and broadcasts it to connected members.
3. For members who are offline, mentioned, or in a DM, it asks the Dispatcher to send a push notification.
4. Attachments are uploaded to R2 first with a signed URL; the message carries only the file ID.

Chat metadata (conversation list, members, last-read positions) lives in D1 so the sidebar and unread counts load with one query.

## Voice flow

Voice rooms, DM calls and screen streaming (decision 0016). Media goes browser to Cloudflare Realtime SFU over WebRTC and never through the Worker.

1. The browser calls `POST /api/v1/voice/rooms/:id/join` with its device id. The Worker checks the session, the room (a conversation id or a lounge id) and the viewer's rights in D1, then makes three subrequests: a Realtime session, TURN credentials (10 minutes) and `VoiceRoom.admit` on the room's Durable Object.
2. The browser opens `/ws/voice/rooms/:id?device=&token=` (session cookie plus a 10 minute token bound to person, device and room). The `VoiceRoom` object keeps the socket (hibernation) and sends the room's state after every change; browsers send their own mute, deafen, camera, sharing, speaking (at most 4 a second) and "Unmute here".
3. Publishing and pulling tracks go through `/api/v1/voice/rooms/:id/tracks/*`; the Worker asks the room that the device and session are in it (and, for pulls, that the tracks are), then makes one Realtime call.
4. Each `VoiceRoom` pushes who is in it to the single `VoiceDirectory` object when that changes, so the chat list reads presence for 40 rooms in one request. Each person has a `VoiceLine` object: every open tab keeps a socket there, so a DM call rings on all of them; it also holds Do not disturb.
5. Devices ping every 15 seconds (answered by the runtime); the room's alarm removes devices silent for 30 seconds. When a room empties its state is cleared; a DM room that had two or more people posts "Call, 12 minutes" in the DM.

Nothing about calls is written to D1 except room settings (`voice_rooms`) and moderation audit lines.

## Files

- Every upload: the browser asks the API for a signed R2 upload URL, uploads directly to R2, then confirms. The API records the file in the `files` table.
- Every download: the API checks access and returns a short-lived signed URL. Buckets are never public.
- Images are compressed in the browser before upload to save R2 space. Per-file size limits are set per module.

## Document PDFs

The issuer's browser renders the PDF from `packages/document-templates`, uploads it, and the API stores its SHA-256 hash and locks the record. See [decision 0005](../17-decisions/0005-pdfs-generated-in-browser.md).

## Scheduled jobs

The free plan allows 5 Cron Triggers per account and 10 ms CPU per run, so each job only finds work and hands it to the Dispatcher.

| Cron (UTC) | Dhaka time | Job |
| --- | --- | --- |
| `0 12 * * 4` | Thursday 18:00 | Log Book auto-fill: for each active member (not exempt, not on leave all week) with no submitted entry and no lines of their own, write the week from their cards (To do, In progress, In review, Done this week) as a submitted, on-time entry. |
| `0 4 * * 5` | Friday 10:00 | Log Book reminder: find active members (not exempt) with no entry for the week that just ended, queue one email each, mark the reminder as sent. |
| `*/5 * * * *` | Every 5 minutes | Meeting reminders (15 minutes before), card due-soon and overdue notifications, next occurrence of recurring meetings, the Git Organizer's hourly read of GitHub. |
| `0 18 * * *` | Daily 00:00 | Housekeeping: expire invites, setup links and temporary passwords; remove expired sessions and stale push subscriptions. |

Two Cron Triggers are kept free for later.

## Dispatcher (email and push)

Free Workers can make only 50 outgoing requests per invocation, and every browser push is one request. The Dispatcher Durable Object works through the `outbox` table in chunks:

- Emails are sent through Brevo, grouping recipients of the same email into one API call where possible.
- Pushes are sent in chunks below the limit; if more remain, the Dispatcher sets an alarm to continue a moment later.
- Failed sends are retried with backoff and marked failed after a few attempts.

## Free plan budget

| Limit | Free allowance | Expected use |
| --- | --- | --- |
| Worker requests | 100,000 per day | API calls from a few dozen people, far below the cap |
| CPU | 10 ms per request | Handlers only validate, query and respond |
| D1 size | 500 MB per database | Everything except chat; years of use for a team this size |
| D1 writes | 100,000 rows per day | Normal use is in the low thousands |
| Durable Objects storage | 5 GB | Chat history |
| R2 | 10 GB | The first limit likely to be reached, by chat files and receipts |
| Brevo | 300 emails per day | Invites, resets, meetings, Friday reminders |
| Cloudflare Realtime and TURN | 1,000 GB egress per month | About 265 GB for a daily 2 hour roundup of 4 people streaming screens (decision 0016) |

If a limit is reached, the Workers Paid plan ($5 per month) raises it without changing this design.
