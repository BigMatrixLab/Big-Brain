# Demo accounts

These invented people exist in the demo data on your computer (`pnpm dev`) and on the live preview (https://big-brain.mkhanmisbah007.workers.dev). They are for trying the app only. Anyone who can read this repository can use them, so never put real data on the preview.

## Password

Every active account uses the same password:

```
correct-horse-battery
```

## Accounts

| Name | Email | Role | Level | Second step (2FA) |
| --- | --- | --- | --- | --- |
| Misbah Khan | `misbah@big-matrix.com` | Software Developer | Member | No |
| Imran Hossain | `imran@big-matrix.com` | Software Developer | Member | No |
| Abdul Karim | `karim@big-matrix.com` | Designer | Member | No |
| Ayesha Rahman | `ayesha@big-matrix.com` | Researcher | Member | No |
| Nadia Karim | `nadia@big-matrix.com` | Research Assistant | Member | No |
| Tahmina Akter | `tahmina@big-matrix.com` | Researcher | Member | Yes |
| Farhan Mahmud | `farhan@big-matrix.com` | Software Developer | Admin | Yes |
| Rafiul Islam | `rafi@big-matrix.com` | Project Manager | Admin | Yes |
| Sadia Chowdhury | `sadia@big-matrix.com` | Office Manager | Admin | Not set up yet: the app makes her set it up first |
| Tanvir Hasan | `tanvir@big-matrix.com` | COO | Superadmin | Yes |
| Dr Monir Uddin | `monir@big-matrix.com` | CEO | Superadmin | Yes |

Two more people show in the app but cannot sign in: Ruma Begum (invited, has not joined yet) and Jamal Uddin (deactivated).

**Which one to pick**

- See everything, including Finance and the audit log: **Tanvir** (Superadmin).
- See every project, the dashboard and everyone's Log Book: **Farhan** (Admin).
- See the app as a normal team member: **Misbah** (Member).

## Accounts with a second step on your computer

After the password, type this code:

```
123456
```

It works only on your computer (`pnpm dev`), never on the live site.

## Accounts with a second step on the live site

You need a real 6-digit code. Use either way below.

**With an authenticator app (recommended)**

1. Install Google Authenticator, Microsoft Authenticator or Authy on your phone.
2. In the app, choose **Add account**, then **Enter a setup key** (not "scan QR code").
3. Account name: `Big Brain demo`. Key: `JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP`. Type: time based.
4. Sign in on the live site with an account from the table that has 2FA, for example `tanvir@big-matrix.com`, and the password above.
5. Type the 6-digit code your phone shows now. Codes change every 30 seconds, so use a fresh one.

All demo accounts with 2FA share this one key, so one entry in your app works for all of them.

**With a recovery code (no phone needed)**

1. Sign in with the email and password.
2. On the code screen choose **Use a recovery code**.
3. Enter one of these codes. Each code works once per account, so move to the next one if a code was already used:

```
ABCD-EFGH  BCDE-FGHJ  CDEF-GHJK  DEFG-HJKL  EFGH-JKLM
FGHJ-KLMN  GHJK-LMNP  HJKL-MNPQ  JKLM-NPQR  KLMN-PQRS
```

## Other demo links

| What | Link (add it after the site address) |
| --- | --- |
| Accept an invite as Ruma Begum (Member) | `/invite/?token=demo-invite` |
| Accept an Admin invite | `/invite/?token=admin-invite` |
| Set a new password for Ayesha | `/reset-password/?token=demo-reset` |
| Check a document is genuine | `/verify/?ref=BMS/HR/2026/0101` |

Each invite and reset link works once. Run `pnpm dev:reset` to get them back on your computer.

## Good to know

- Five wrong passwords in a row lock an account for 15 minutes.
- Changes you make on the live site stay there for everyone using the preview.
- These values come from `apps/api/src/seed/accounts.ts` and `apps/api/src/modules/people/seed.ts`.
