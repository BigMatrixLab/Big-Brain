# Decisions

One file per decision, numbered in order. A decision is never edited after it is accepted; a later decision replaces it and says so.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-tech-stack.md) | Tech stack: TypeScript on Cloudflare's free plan | Accepted |
| [0002](0002-chat-encrypted-at-rest-not-e2ee.md) | Chat encrypted in transit and at rest, not end-to-end | Accepted |
| [0003](0003-password-hashing-on-free-plan.md) | Lighter password hashing on the free Workers plan | Accepted, revisit on paid plan |
| [0004](0004-static-export-frontend.md) | Frontend is a static export | Accepted |
| [0005](0005-pdfs-generated-in-browser.md) | PDFs generated in the browser | Accepted |
| [0006](0006-chat-storage-in-durable-objects.md) | Chat messages stored in Durable Objects | Accepted |
| [0007](0007-no-offsite-backup-for-now.md) | No off-site backup for now | Accepted, revisit before finance goes live |
| [0008](0008-two-themes-standard-and-fui.md) | Two themes: Standard (default) and FUI | Accepted |
| [0009](0009-lucide-icons.md) | Lucide is the icon set | Accepted |
| [0010](0010-components-use-theme-reference-css.md) | React components use each theme's reference CSS | Accepted |
| [0011](0011-auth-built-in-house.md) | Authentication built in-house, not on Better Auth | Accepted, replaces part of 0001 |
| [0012](0012-files-through-signed-worker-urls.md) | Files move through signed URLs on the Worker | Accepted |
| [0013](0013-cron-worker-wakes-api-jobs.md) | Cron Worker wakes API jobs through a service binding | Accepted |
| [0014](0014-fund-tracker-opens-funds.md) | Fund tracker opens funds through the finance service | Accepted |
| [0016](0016-voice-on-cloudflare-realtime.md) | Voice, video and streaming on Cloudflare Realtime SFU; nothing about calls stored | Accepted |
| [0017](0017-leave-management.md) | Leave is its own module and counts half days | Accepted |
| [0018](0018-library-storage-on-r2-with-export.md) | Library files stay on R2, with a storage meter and a full export | Accepted |
| [0019](0019-frontend-and-api-on-separate-accounts.md) | Frontend and API on separate Cloudflare accounts, joined by a proxy | Accepted, not built yet |
| [0020](0020-document-pdfs-drawn-and-saved-in-browser.md) | Document PDFs are drawn in the browser and saved as files | Accepted, refines 0005 |
| [0021](0021-guest-meetings.md) | Guest meetings: one room, joined with a link | Accepted, refines 0016 |
| [0022](0022-git-organizer-reads-github.md) | Git Organizer keeps a read-only copy of GitHub's repository list | Accepted |
| [0023](0023-passkeys.md) | Passkeys, verified with Web Crypto, replace password and 2FA at sign-in | Accepted, extends 0011 |
| [0024](0024-pictures-in-notes.md) | A note's pictures are named by file id in its Markdown | Accepted |
| [0025](0025-gifs-from-klipy.md) | GIFs come from KLIPY, called from the browser | Accepted |

Each file has: status, date, context, decision, consequences.
