# 0023. Passkeys, verified with Web Crypto, replace password and 2FA at sign-in

- **Status:** Accepted, extends 0011
- **Date:** 2026-12-29

## Context

Signing in takes an email, a password and, for Admins and Superadmins, a code. Passkeys (WebAuthn) do the same with one touch and cannot be phished. The API runs on the free Workers plan with 10 ms of CPU per request, and decision 0011 keeps authentication in-house on Web Crypto.

## Decision

1. Passkeys are optional, for everyone, up to 10 per account. Email and password stay, so losing a device locks nobody out.
2. A passkey sign-in skips the 2FA code. The server requires user verification (fingerprint, face or PIN), so it proves two factors by itself. Admins and Superadmins must still have 2FA set up, because their password still works.
3. Passkeys are discoverable: the sign-in page asks for no email.
4. Verification is our own code (`apps/api/src/lib/webauthn.ts`) on Web Crypto, for ES256 and RS256. We ask for no attestation, and the browser gives the public key as SPKI, so no CBOR parser and no library are needed.
5. Challenges are signed (HMAC with the auth secret), not stored. The sign-in page asks for one every time it opens, and this way a visitor who never signs in writes nothing. A challenge is written down only when used, so it works once.
6. Adding a passkey needs the account's password. Only the person can add one. A Superadmin can remove all of someone's.
7. The relying party id is the host of `APP_URL`, `ops.big-matrix.com`.

## Consequences

- Moving the app to another address makes every passkey stop working. People then add new ones with their password.
- A password reset does not end passkeys. For a stolen device, a Superadmin removes them.
- We own the security of the checks, so `apps/api/test/passkeys.test.ts` signs with real keys and tries each way to cheat.
- Browsers without `getPublicKey()` (before 2023) cannot add a passkey.
- Migration `0045_passkeys` adds two tables.
