# 0007. No off-site backup for now

- **Status:** Accepted (revisit before real finance data is entered)
- **Date:** 2026-11-18

## Context

The feature plan recommends daily off-site backups. For now the team chose not to set one up.

## Decision

Rely on Cloudflare's own protections for launch:

- D1 Time Travel can restore a database to any point in the last 7 days on the free plan.
- Soft delete and edit history in the app mean most mistakes can be undone without a restore.

## Consequences

- If the Cloudflare account were lost or locked, all data would be lost.
- Mistakes older than 7 days can only be fixed through the app's own history, not a database restore.
- Before finance and payslip data goes live, revisit this. A free option is a scheduled GitHub Actions job that exports D1 and R2 to an encrypted archive stored elsewhere.
