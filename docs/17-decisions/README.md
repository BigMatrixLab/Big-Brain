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
| [0014](0014-standard-ink-world.md) | Standard theme: ink on paper | Accepted |
| [0015](0015-calendar-sync.md) | Calendar sync: a secret feed link, then direct sync into the main Google calendar | Accepted, Google verification waits for the owner's domain |
| [0016](0016-voice-on-cloudflare-realtime.md) | Voice, video and streaming on Cloudflare Realtime SFU; nothing about calls stored | Accepted |

Each file has: status, date, context, decision, consequences.
