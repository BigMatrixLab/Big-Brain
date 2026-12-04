# 0018. Library files stay on R2, with a storage meter and a full export

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

The Document Hub gains a library for MoUs, NDAs, contracts and funding paperwork, mostly PDFs and some images. R2's free plan holds 10 GB, shared with every other file in the app (chat, receipts, payslips, card attachments). A typed PDF is 0.1 to 1 MB and a scanned one 1 to 5 MB, so 10 GB holds roughly 3,000 to 10,000 documents. Past 10 GB, R2 costs about $0.015 per GB per month, with no download fees.

Other free options were considered:

- A GitHub repository: against GitHub's terms as file storage, 100 MB per file, slows past a few GB, keeps every file in history forever, and the Worker would hold a token that reads every contract.
- Google Drive: 15 GB shared with Gmail, no short-lived links, every file passes through the Worker, and company files would belong to one person's account.
- Backblaze B2: 10 GB free and S3 compatible. A good second bucket if R2 fills up.

## Decision

- Library files go to the existing private R2 bucket through signed Worker URLs (decision 0012). Each file is at most 25 MB; images are shrunk in the browser before upload.
- Each `files` row records its `bucket` (default `r2-main`), so a second bucket can be added later without moving old files.
- Superadmins get a storage meter (sum of stored bytes, by module) with a warning at 8 GB.
- Superadmins can download a file list (CSV and JSON) and export every file into readable folders from the browser (File System Access API, Chrome and Edge on a computer). The Worker only streams each file, so the export fits the free plan's CPU limit.
- A whole-bucket copy for moving servers uses rclone with an R2 access key; the steps live in `docs/13-operations/`.
- Only PDFs and common raster images are served for display in the browser; every other type is served as a download, with `nosniff`.

## Consequences

- No new service or account. The 10 GB is shared, so the meter matters.
- Nothing is hard-deleted, so stored space never shrinks on its own.
- The in-app export does not work on phones or Safari. rclone covers those cases and large moves.
- An export is only usable together with the file list and a database export (`wrangler d1 export`). This also gives a manual off-site backup, which decision 0007 left for later.
