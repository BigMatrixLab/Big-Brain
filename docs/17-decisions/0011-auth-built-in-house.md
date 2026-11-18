# 0011. Authentication is built in-house, not on Better Auth

- **Status:** Accepted (replaces the "Authentication and 2FA" row of 0001)
- **Date:** 2026-11-19

## Context

Decision 0001 named Better Auth for sign-in and 2FA. Most of Big Brain's account flows are custom: invite-only accounts, a second step that offers authenticator, email code or recovery code, a Superadmin-issued temporary password that works once and forces a change, lockout after five failures, new-device emails, and a sign-in response shape (`next: done | two_factor | change_password`) that the web client already uses. Wrapping Better Auth would mean overriding most of it, plus its own tables and a custom hasher anyway (decision 0003).

## Decision

- Sessions, password hashing, TOTP, email codes and recovery codes are implemented in `apps/api` with Web Crypto only (`src/lib`, `src/common/session.ts`).
- Sessions live in the D1 `session` table as SHA-256 hashes of a random token sent in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie. A pending sign-in (second step, temporary password) is a session with its own stage and a 10 minute life.
- Passwords stay as decision 0003 describes: PBKDF2-SHA256, salt, pepper, parameters stored with each hash.
- TOTP secrets are AES-GCM encrypted with `TOTP_ENCRYPTION_KEY`; recovery codes are stored only as hashes.

## Consequences

- No third-party auth library to keep compatible with the free Workers CPU limit.
- The team owns the security of these flows, so they need the tests in `apps/api/test/auth.test.ts` to stay thorough.
- Table names follow `docs/08-database` (`user`, `session`, `two_factor`) without the Better Auth `account` and `verification` tables.
