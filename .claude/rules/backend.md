# Backend

Rules for `apps/api` and `apps/worker`.

- Hono on Cloudflare Workers. Free plan: 10 ms CPU per request, 50 D1 queries and 50 subrequests per invocation. Design every handler to fit.
- Every endpoint checks, on the server: signed-in session, permission level, and (for project data) project membership. Admins and Superadmins pass project checks.
- Writes that must succeed together go in one `db.batch()`.
- Nothing is hard-deleted: set `deleted_at` and `deleted_by`. Queries exclude soft-deleted rows by default.
- Tables with history (cards, Log Book entries, finance records, documents) write a row to their history table in the same batch as the change.
- Sensitive actions write to `audit_log` in the same batch: role and level changes, finance changes, document issue, password and 2FA resets, chat exports, sessions revoked, and views of finance records or other people's documents.
- File access always goes through the API, which checks access and returns a short-lived signed R2 URL. No public buckets.
- Email goes through Brevo; batch recipients into as few API calls as possible.
- Return errors in the shared error format (`docs/07-api/README.md`). Never leak stack traces.
