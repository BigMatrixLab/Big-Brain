# 0012. Files move through short-lived signed URLs on the Worker

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

The architecture asks for private R2 files reached only through short-lived signed URLs. R2's own presigned URLs need S3 API keys stored as secrets and do not work against the local R2 simulator, so uploads could not be tried in local development.

## Decision

- The API records a file row, then returns a URL on the Worker itself (`/api/v1/files/:id/blob?exp=&sig=`), signed with HMAC-SHA256 using `AUTH_SECRET`. Upload links last 10 minutes, download links 5 minutes.
- The Worker streams the body to or from the R2 binding. Access is checked before a download link is issued, by the module that owns the file (`registerFileAccess`).
- Profile photos are served at `/api/v1/people/:id/avatar` to any signed-in person.

## Consequences

- No R2 S3 keys to manage, and the same code works locally and in production.
- File bytes pass through the Worker. Streaming uses almost no CPU, but each transfer counts as a Worker request.
