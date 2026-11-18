# 0013. The cron Worker wakes jobs in the API through a service binding

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

`apps/worker` runs the Cron Triggers. The jobs need the same rules as the API (who is exempt from the Log Book, who is invited to a meeting, when a card is overdue). Apps may not import from each other, and moving every rule into `packages/` would duplicate the modules.

## Decision

- `apps/worker` is a thin scheduler. On each trigger it calls `POST /api/internal/jobs/<name>` on the main Worker through a service binding, with a shared `CRON_SECRET`.
- The jobs live with their modules in `apps/api` and register themselves (`registerJob`). Each job only finds work and writes outbox rows; the Dispatcher sends them.

## Consequences

- One copy of every rule. The job route answers `not_found` without the secret.
- Each job runs as its own API invocation with its own 10 ms CPU and 50 query budget.
