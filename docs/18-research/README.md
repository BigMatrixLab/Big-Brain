# Research

Notes behind the stack decision (November 2026).

## Free hosting options considered

| Option | Finding |
| --- | --- |
| Cloudflare Workers free plan | 100,000 requests per day, 10 ms CPU per request. Chosen. |
| Django on Workers | Possible through Python Workers, but the adapter says it needs the paid plan because Django exceeds the free CPU limit. Rejected. |
| Oracle Cloud Always Free | Arm allowance cut in 2026 from 4 cores and 24 GB to 2 cores and 12 GB; capacity is unreliable in many regions. Not chosen. |
| Free managed tiers (Vercel, Supabase) | Tight limits and pausing of idle projects. Not chosen. |

## Storage

- Cloudflare R2 free tier: 10 GB-month of standard storage, 1 million writes and 10 million reads per month, free egress.
- D1 free: 500 MB per database, 5 GB per account, 5 million rows read and 100,000 written per day.

## Email

- Brevo free: 300 emails per day. Chosen.
- Resend: smaller free monthly allowance, better developer experience.

## Password hashing on Workers

- Strong scrypt, Argon2id or high-iteration PBKDF2 exceeds the free 10 ms CPU limit; Better Auth sign-up fails with "Worker exceeded CPU time limit".
- Chosen: lighter PBKDF2 with a pepper, plus mandatory 2FA for Admins ([decision 0003](../17-decisions/0003-password-hashing-on-free-plan.md)).

## Sources

- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [django-cf (Django on Workers)](https://pypi.org/project/django-cf/0.2.4/)
- [Oracle Always Free Arm allowance halved](https://terminalbytes.com/oracle-cloud-free-tier-changes-2026)
- [Brevo free tier](https://tajo.io/blog/free-transactional-email-guide)
- [Better Auth CPU limit on Workers](https://www.answeroverflow.com/m/1357795265108512808)
