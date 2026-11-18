# 0003. Password hashing on the free Workers plan

- **Status:** Accepted (revisit when moving to the paid plan)
- **Date:** 2026-11-18

## Context

Strong password hashing (scrypt, Argon2id, or PBKDF2 at the iteration counts security guidelines recommend) takes far more than the 10 ms of CPU a free Worker gets per request. Better Auth's default scrypt hasher fails on the free plan with "Worker exceeded CPU time limit". The options were: pay $5 per month, use a separate free auth provider, or use lighter hashing.

## Decision

Stay on the free plan and use lighter hashing:

- Passwords are hashed with PBKDF2-SHA256 through the Workers built-in Web Crypto API, plugged into Better Auth as a custom hasher.
- The iteration count is the highest that reliably stays under the CPU limit, set by measuring in production, not guessed.
- A secret pepper (stored as a Worker secret, never in the database) is added before hashing.
- Every stored hash records its algorithm and parameters, so it can be upgraded later.

To make up for the weaker hash:

- 2FA is mandatory for Admins and Superadmins.
- Sign-in attempts are rate limited per account and per IP, with temporary lockout.
- Minimum password length is 12 characters, checked against a list of common passwords.

## Consequences

- If the database leaked, passwords would be easier to crack than with a full-strength hash. The pepper means a database leak alone is not enough.
- When the project moves to the Workers Paid plan, switch to a full-strength hash and re-hash each password the next time its owner signs in.

## Sources

- [Better Auth on Workers: CPU limit errors during sign-up](https://www.answeroverflow.com/m/1357795265108512808)
- [Email and password authentication on Cloudflare Workers](https://flaviocopes.com/native-email-password-authentication-cloudflare-workers/)
