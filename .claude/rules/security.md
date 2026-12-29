# Security

See `docs/09-security/README.md`.

- Accounts are invite-only. Public sign-up does not exist.
- 2FA is mandatory for Admin and Superadmin. Authenticator app first, email code as fallback, recovery codes always.
- Passwords: PBKDF2-SHA256 with a secret pepper, parameters stored with each hash (decision 0003). Minimum 12 characters. Rate limit sign-in per account and per IP.
- Passkeys are optional and stand in for password plus 2FA (decision 0023). Adding one needs the password; only public keys are stored; user verification is always required.
- Sessions live in D1 and are sent as `HttpOnly`, `Secure`, `SameSite=Lax` cookies. Users can see and revoke sessions; deactivation revokes all of them.
- Secrets (pepper, Brevo key, VAPID private key, auth secret) are Worker secrets. Never commit them; `.env.example` lists names only.
- Files are private. Access is checked per request and served through short-lived signed URLs.
- Superadmins cannot read private channels or DMs in the app; only an audited export.
- Every sensitive action writes to the audit log (see `backend.md`).
- Never log passwords, tokens, 2FA codes, salaries or file contents.
