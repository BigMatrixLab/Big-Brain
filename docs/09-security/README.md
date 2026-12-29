# Security

Big Brain holds salaries, finance records, personal documents and private chat. The two risks the design guards against are **data leaking** and **data being lost**. Rules for developers are in `.claude/rules/security.md`.

## Accounts

- Invite only. A Superadmin creates the invite; the person sets a password from a one-time link that expires.
- Deactivated accounts keep their data and lose all sessions immediately.
- The last remaining Superadmin cannot be demoted or deactivated.

## Passwords

- PBKDF2-SHA256 through Web Crypto, with a secret pepper and per-user salt. Parameters are stored with each hash so it can be upgraded ([decision 0003](../17-decisions/0003-password-hashing-on-free-plan.md)).
- Minimum 12 characters, checked against a list of common passwords.
- Self-service reset by email link, or a Superadmin-issued temporary password that is emailed directly to the person, works once, expires after 24 hours and forces a new password at next sign-in.

## Two-factor authentication

| Method | Use |
| --- | --- |
| Authenticator app (TOTP) | Recommended |
| Email code | Fallback |
| Recovery codes | Shown once at setup; each works once |

- Mandatory for Admin and Superadmin. Anyone promoted must set it up before continuing (`two_factor_required`).
- Optional for Members, with a dismissible reminder after each fresh password sign-in.
- A Superadmin can reset someone's 2FA; this is audited.

## Passkeys

- Optional for everyone, up to 10 per account ([decision 0023](../17-decisions/0023-passkeys.md)). A passkey counts as both factors: having the device, and unlocking it. The server refuses one that was not unlocked.
- Only the public key is stored. A passkey works only on the app's own address, so a copied sign-in page cannot use it.
- Adding one needs the account's password. Adding and removing send an email and are audited.
- A password reset does not remove passkeys. After a lost or stolen device, a Superadmin removes the person's passkeys and signs out their sessions.

## Sign-in protection

- Failed sign-ins are counted per account and per IP. After repeated failures the account is locked for a short period.
- An email is sent when an account signs in from a new device.

## Sessions

- Stored in D1, sent as `HttpOnly`, `Secure`, `SameSite=Lax` cookies.
- State-changing requests are accepted only from Big Brain's own origin.
- Each person can see and revoke their sessions; Superadmins can force logout anyone.

## Permissions

Checked on the server for every request. The UI hiding a button is never the protection.

| Capability | Member | Admin | Superadmin |
| --- | --- | --- | --- |
| Invite, reset passwords and 2FA, deactivate | No | No | Yes |
| Roles, colours, permission levels | No | No | Yes |
| Create projects | No | Yes | Yes |
| See and work in projects | Own only | All | All |
| Read all Log Books | No | Yes | Yes |
| Entity dashboard | No | Yes | Yes (with finance) |
| Finance | Own requests, salary, status | Own requests, salary, status | Full |
| Document Hub | Own documents | Full | Full |
| Private channels and DMs | Own only | Own only | Own only, plus audited export |

Inside a project, Leads and the Overseer can manage members, boards, settings and meetings.

## Data protection

- All traffic over HTTPS. Data encrypted at rest by Cloudflare (D1, R2, Durable Objects).
- R2 buckets are private. Files are served through short-lived signed URLs after an access check.
- Issued documents store a SHA-256 hash; the public verification page confirms a document without exposing others.
- Secrets live in Worker secrets, never in the repository.
- Logs never contain passwords, tokens, 2FA codes, salaries or file contents.

## Audit log

Append-only. Records actor, action, target, time and IP for:

- Role and permission level changes; invites; deactivation and reactivation
- Password resets, 2FA resets, forced logouts
- Every Finance create, edit, delete, month close and reopen, and expense decision
- Document issue and revision
- Views of finance records and of other people's documents
- Chat exports
- Restores from Trash

Superadmins can read the audit log; nobody can edit it.

## Voice and video

- Every voice route checks the session and the room on the server: conversation membership for channel and DM rooms (Superadmins cannot join private rooms or DM calls they are not part of), active status for lounges, Admin level for room settings and lounges, Admin, Superadmin or project lead for moderation in meeting rooms, and in a DM call only a Superadmin who is in it (mute, stop a screen share, remove; never move).
- Track calls also check that the device and its Realtime session belong to the person and the room, and a device can pull only tracks published in the same room.
- Room socket tokens and TURN credentials last 10 minutes and are bound to one person, device and room; the socket also needs the session cookie.
- The Realtime app token and TURN key are Worker secrets, never sent to browsers. Cloudflare's error text is logged by code only.
- Moderation and room switches are audited. Nothing about calls is stored: no recording, no media, no join or leave history. Media is encrypted in transit (DTLS-SRTP), not end to end; the SFU can technically see it (decision 0016, like chat's 0002).
- The browser asks for the microphone and camera only when someone joins or tests them in Settings, never on page load.

## Known trade-offs

- Lighter password hashing on the free plan ([0003](../17-decisions/0003-password-hashing-on-free-plan.md)).
- No off-site backup yet ([0007](../17-decisions/0007-no-offsite-backup-for-now.md)).
- Chat is readable by the server so it can be searched ([0002](../17-decisions/0002-chat-encrypted-at-rest-not-e2ee.md)).
