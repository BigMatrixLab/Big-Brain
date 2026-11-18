# 0004. Frontend is a static export

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

Next.js can run with server rendering on Workers through the OpenNext adapter, but free-plan Workers have a 3 MiB compressed size limit for that bundle and the 10 ms CPU limit per request. Everything in Big Brain sits behind a login, so search engines and first-paint server rendering add nothing.

## Decision

`apps/web` is built with Next.js `output: "export"` into static files and served as Workers static assets. All data is loaded in the browser from `apps/api`.

## Consequences

- Serving the frontend costs no Worker CPU at all.
- No Next.js server features: no Server Actions, no server-side rendering, no Next.js image optimization. Routing uses the App Router with client components.
- Pages for a specific record (for example one project) read the ID in the browser, using query parameters or the Workers static assets single-page-application fallback, because a static export cannot pre-build a page for every ID.
- The app can be installed as a PWA, which browser push on iPhone requires.
