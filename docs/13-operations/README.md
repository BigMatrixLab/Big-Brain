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

## Storage meter, file list and export

Superadmins open **Document Hub › Storage**. The meter adds up every stored file (the `files` table) against the free 10 GB, split by module. Past 8 GB a banner shows on the Hub and every Superadmin is told once a month (in-app, email, push), from the daily `document-expiry` job.

- **File list:** Download CSV or JSON: path, name, module, entity, project, owner, uploaded date, size, checksum and storage key for every file. Each download is written to the audit log (`storage.exported`).
- **Export all files** (Chrome or Edge on a computer): pick a folder and the browser saves each file into readable folders, such as `Lab/Funding/ICT Division grant award letter.pdf` or `People/Ayesha Rahman/CV.pdf`. Earlier versions of an organisation file are saved as `Title (v2).pdf`. Running it again skips files already in the folder. Files whose bytes are missing from R2 are counted as "could not be saved".

### Copying the whole bucket with rclone

For a move to another server, copy the R2 bucket in one command and keep the file list next to it (the list maps each `storageKey` to its readable path).

1. Create an R2 API token with read access (Cloudflare dashboard › R2 › Manage API tokens) and note the account id, access key and secret.
2. Add a remote: `rclone config create bigmatrix-r2 s3 provider=Cloudflare access_key_id=<key> secret_access_key=<secret> endpoint=https://<account-id>.r2.cloudflarestorage.com`.
3. Copy: `rclone copy bigmatrix-r2:<bucket-name> ./big-matrix-files --progress`. Rerunning only copies what changed.
4. Download the JSON file list from the Hub and keep it with the copy.
