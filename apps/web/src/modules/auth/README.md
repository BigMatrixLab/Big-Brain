# auth

Accounts & Security: sign in, the second step (2FA), password reset, invites, two-step sign-in setup, plus the system pages that live outside the app shell (404, offline, install guide).

## Pages

| Route | Page component | Notes |
| --- | --- | --- |
| `/sign-in/?next=` | `pages/sign-in-page.tsx` | Email and password. `next` only accepts paths inside Big-Matrix Ops (`lib/next-path.ts`). |
| `/sign-in/verify/` | `pages/verify-page.tsx` | Authenticator code, email code (30 s resend), recovery code, remember this device. |
| `/sign-in/new-password/` | `pages/new-password-page.tsx` | After a Superadmin-issued temporary password. |
| `/forgot-password/` | `pages/forgot-password-page.tsx` | Same answer for any email. |
| `/reset-password/?token=` | `pages/reset-password-page.tsx` | Checks the link first; expired state with "Request a new link". |
| `/invite/?token=` | `pages/invite-page.tsx` | Stepper: password, profile, two-step sign-in (required for Admin and Superadmin invites). |
| `/settings/security/2fa/` | `pages/two-factor-page.tsx` | Inside the app shell. QR code, code, recovery codes (download and copy). |
| `/offline/`, `/install/`, 404 | `pages/offline-page.tsx`, `pages/install-page.tsx`, `pages/not-found-page.tsx` | System pages. They can move to a `system` module later. |

Public pages share `components/public-frame.tsx` (centred, footer, mock panel) through `app/(public)/layout.tsx`.

## Mock credentials

The mock API (`packages/api-client/src/modules/auth.ts`, `MOCK_AUTH`) behaves like the real one:

| What | Value |
| --- | --- |
| Password for every active fixture person | `correct-horse-battery` |
| Temporary password (asks for a new one) | `temporary-pass` |
| Members without 2FA (straight in) | `nadia@big-matrix.com`, `ayesha@big-matrix.com`, `misbah@big-matrix.com` |
| 2FA accounts (second step) | `tahmina@big-matrix.com`, and every Admin and Superadmin (`farhan@`, `tanvir@`, `monir@` ...) |
| Authenticator or email code | `123456` |
| Recovery code | `ABCD-EFGH` |
| Invite links | `/invite/?token=demo-invite` (Ruma Begum, Member), `admin-invite` (Admin, 2FA required), `expired-invite` |
| Reset link | `/reset-password/?token=demo-reset` |
| Wrong current password in Settings | `wrong-password` (any other current password is accepted) |

Five wrong passwords pause the account for 15 minutes; five wrong codes end the second step. The session lives in `localStorage` `bb.mock.session` and is signed in by default, so the app can be clicked through. A successful sign-in sets `sessionStorage` `bb.freshSignIn = "1"` for the shell's sign-in prompts and switches the mock viewer to that person.
