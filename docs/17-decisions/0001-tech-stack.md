# 0001. Tech stack

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

Big Brain must cost nothing to run for now. The team chose Cloudflare's free developer platform for hosting and storage. The first backend choice was Django, but Django cannot run within the free Workers plan: a free Worker gets 10 ms of CPU per request, and the Django adapter for Workers states it needs the paid plan for production.

## Decision

Everything is TypeScript and runs on Cloudflare's free plan.

| Layer | Choice |
| --- | --- |
| Language | TypeScript everywhere |
| Monorepo | pnpm workspaces |
| Frontend (`apps/web`) | Next.js (React) built as a static export, served as Workers static assets |
| Styling | Tailwind CSS with custom components only. No Material Design look. |
| API (`apps/api`) | Cloudflare Worker using Hono |
| Database | Cloudflare D1 (SQLite) with Drizzle ORM |
| Files | Cloudflare R2 |
| Live chat | Durable Objects (SQLite-backed) with WebSockets |
| Scheduled jobs (`apps/worker`) | Cloudflare Cron Triggers |
| Authentication and 2FA | Better Auth (TOTP, email OTP, backup codes) with a custom PBKDF2 hasher (see [0003](0003-password-hashing-on-free-plan.md)) |
| Email | Brevo (transactional API) |
| Browser push | Web Push with VAPID keys |
| PDFs | Generated in the browser (see [0005](0005-pdfs-generated-in-browser.md)) |
| Validation | Zod, shared through `packages/validation` |

## Free plan limits that shape the design

| Service | Free limit |
| --- | --- |
| Workers requests | 100,000 per day (resets 00:00 UTC) |
| Workers CPU | 10 ms per request and per Cron Trigger run |
| Subrequests | 50 per invocation |
| Cron Triggers | 5 per account |
| D1 | 10 databases, 500 MB per database, 5 GB per account, 5 million rows read and 100,000 rows written per day, 50 queries per invocation, 7 days of Time Travel |
| Durable Objects | 100,000 requests per day, 5 million SQLite rows read and 100,000 written per day, 5 GB stored |
| R2 | 10 GB-month storage, 1 million writes and 10 million reads per month, free egress |
| Brevo | 300 emails per day |

## Consequences

- Every request handler must stay small and mostly wait on I/O, never compute heavily.
- Heavy work moves to the browser (PDFs) or is avoided (server-side image processing).
- Chat messages live in Durable Objects, not D1, so the main database stays far below 500 MB (see [0006](0006-chat-storage-in-durable-objects.md)).
- Upgrading to the Workers Paid plan ($5 per month) later removes most limits without changing the architecture.
- Django is no longer used; Python is not part of the stack.

## Sources

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Workers pricing](https://developers.cloudflare.com/workers/about/pricing)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [django-cf (Django on Workers)](https://pypi.org/project/django-cf/0.2.4/)
