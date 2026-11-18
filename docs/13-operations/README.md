# Operations

Runbooks for keeping Big Brain healthy.

## Monthly check

- Cloudflare dashboard: Worker requests, D1 reads and writes, D1 size, Durable Objects storage, R2 storage.
- Brevo: daily sending stayed under 300.
- If any is above 70% of its free limit, plan the next step (clean up, compress, or move to the $5 Workers Paid plan).

## Restore the database to an earlier point

D1 Time Travel keeps 7 days on the free plan.

1. Find the time just before the problem (audit log and history tables help).
2. Restore staging first if possible and check the data.
3. Restore production with `wrangler d1 time-travel restore` to that time.
4. Record what happened in the audit notes.

Anything older than 7 days must be fixed through the app's own history and Trash.

## Common requests

| Request | Who | How |
| --- | --- | --- |
| Forgot password | The person | "Forgot password" email link |
| Forgot password, no email access | Superadmin | Issue a temporary password |
| Lost phone and recovery codes | Superadmin | Reset 2FA; the person sets it up again |
| Someone leaves | Superadmin | Deactivate (data stays, sessions end) |
| Deleted something by mistake | Admin or Superadmin | Restore from Trash |
| Wrong number in a closed month | Superadmin | Reopen the month, correct, close again (all audited) |

## Incident checklist

1. Is the app down, slow, or showing wrong data?
2. Check the Cloudflare dashboard for errors and free plan limits reached (limits reset at 00:00 UTC, 06:00 Dhaka).
3. Roll back the last deploy if it caused the problem.
4. If data is wrong, stop further changes, then restore (above).
5. Write a short note in `docs/13-operations/incidents/` with what happened and what changes.
