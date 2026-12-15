# Worker

The scheduler. It only holds the Cron Triggers: on each one it calls a job in the main API Worker through a service binding (`API` -> `big-brain`) with `POST /api/internal/jobs/<name>` and the `x-cron-secret` header. The jobs themselves live in `apps/api/src/modules` (decision 0013), so they use the same rules and data code as the API. A job only finds work and queues email and push; the API's Dispatcher sends them.

## Crons (UTC; Dhaka is UTC+6)

| Cron | Dhaka time | Jobs called |
| --- | --- | --- |
| `0 12 * * 4` | Thursday 18:00 | `logbook-autofill` |
| `0 4 * * 5` | Friday 10:00 | `logbook-reminder` |
| `* * * * *` | every minute | `meeting-alerts` |
| `*/5 * * * *` | every 5 minutes | `meeting-reminders`, `chat-reminders`, `scheduled-messages`, `card-due` |
| `0 18 * * *` | every day 00:00 | `housekeeping` (expired sessions, old push subscriptions and sent outbox rows) |

The schedule is in `wrangler.jsonc` and the cron-to-job map is `JOBS` in `src/index.ts`. Keep them in step.

## Settings

- Secret `CRON_SECRET`: must match the API's. Set it in both: `wrangler secret put CRON_SECRET` in `apps/api` and in `apps/worker`.
- Service binding `API` points at the Worker named `big-brain`, so deploy `apps/api` first.

## Commands

```sh
pnpm dev          # wrangler dev on port 8788 with --test-scheduled
pnpm typecheck
wrangler deploy   # after apps/api is deployed
```

To fire a cron by hand while `pnpm dev` runs: `curl "http://localhost:8788/__scheduled?cron=0+4+*+*+5"`. The API must be running too.

Other planned work (PDF generation, off-site backups) is not part of this Worker: PDFs are made in the browser (decision 0005) and backups are open (decision 0007).
