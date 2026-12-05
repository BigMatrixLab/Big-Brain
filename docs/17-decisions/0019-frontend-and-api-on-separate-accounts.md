# 0019. Frontend and API on separate Cloudflare accounts, joined by a proxy

- **Status:** Accepted, not built yet
- **Date:** 2026-12-04

## Context

The owner wants the frontend on one Cloudflare account at `ops.big-matrix.com` (the `big-matrix.com` zone is already on Cloudflare there) and the API on another account at its `workers.dev` address.

`workers.dev` is on the Public Suffix List, so `<api>.workers.dev` and `ops.big-matrix.com` are different sites. If the browser called the API directly, the session cookie (`SameSite=Lax`) would be a third-party cookie: Safari blocks it, Chrome is moving the same way, and sign-in would break. CORS would also be needed on every call.

## Decision

- Account A runs one Worker on `ops.big-matrix.com`. It serves the static export (Workers static assets) and forwards every `/api/*` request, including WebSocket upgrades for chat and voice, to the API's `workers.dev` address with `fetch`.
- To the browser everything is one origin, so cookies, signed file URLs (decision 0012) and WebSockets work unchanged, with no CORS.
- Account B keeps the API Worker, D1, R2, the chat and dispatcher Durable Objects and the cron Worker (its service binding, decision 0013, stays within account B).
- The proxy adds a shared secret header (`x-bb-proxy`, a Worker secret on both accounts). The API rejects any request without it, so the `workers.dev` address cannot be used to skip the proxy.
- The proxy passes the visitor's IP (`CF-Connecting-IP`) in `x-bb-client-ip`. The API trusts that header only when the secret matches, so sign-in rate limits stay per person.
- `appUrl` becomes `https://ops.big-matrix.com` for email links, push links and the Google Calendar redirect.
- The deploy script takes an account ID per side and deploys both.

## Consequences

- Every API call counts as a request on both accounts (100,000 a day free on each). Static pages and assets do not count. This setup does not raise the API's free limits.
- About 1 to 5 ms extra per API call. The proxy only streams, so its CPU use is tiny.
- Mail can be sent from a `big-matrix.com` address once the domain is verified in Brevo.
- The Google Cloud OAuth client needs the new redirect address.
- Two accounts' secrets must be kept in step (the proxy secret).
