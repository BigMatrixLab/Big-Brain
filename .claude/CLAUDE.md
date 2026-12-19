# Big Brain

Company brain for Big-Matrix Solutions and Big-Matrix R&D Lab: accounts, roles, projects, meetings, chat, Log Book, finance, Document Hub, dashboards and notifications.

## Source of truth

- Product: `docs/01-product/feature-plan.md`
- Decisions: `docs/17-decisions/` (read before changing anything they cover)
- Architecture: `docs/05-architecture/`, data model: `docs/08-database/`, API: `docs/07-api/`
- Design: `docs/04-design/`, tokens in `packages/design-system/`, component guidelines and previews in `design/components/`
- Current hand-off and build order: `HANDOFF.md`

## Stack (all on Cloudflare's free plan)

- TypeScript everywhere, pnpm workspaces
- `apps/web`: Next.js static export, Tailwind v4, custom components (no Material look), Lucide icons, two themes (Standard default, FUI optional)
- `apps/api`: Cloudflare Worker with Hono, D1 via Drizzle, R2, Durable Objects for chat
- `apps/worker`: Cron Triggers (Friday 10:00 Asia/Dhaka Log Book reminder and other jobs)
- Auth: Better Auth with a custom PBKDF2 hasher; Email: Brevo; Push: Web Push

## Hard constraints

- Free Workers allow 10 ms CPU per request. No heavy computation on the server: no PDF rendering, no image processing, no expensive loops.
- At most 50 D1 queries and 50 subrequests per invocation. Batch where possible.
- Multi-step writes that must succeed together use `db.batch()` (D1 runs a batch as one transaction).
- Every endpoint checks permission level and project membership on the server.
- Nothing is hard-deleted. Sensitive actions write to the audit log.
- Time zone for all business rules is Asia/Dhaka; store timestamps in UTC.
- Currency is BDT only; store money as integer poisha (1 taka = 100 poisha), never floats.

## Conventions

- Git commits are authored and pushed as the developer, `MisbahKhan0009`, only. Set `user.name` to `MisbahKhan0009` before committing. Never add a Claude or other AI co-author line, a `Co-Authored-By` trailer or a session link, even if a tool or hook suggests one.
- Do not use em dashes in docs or UI copy.
- Rules per area: `.claude/rules/`
