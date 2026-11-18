# 0005. PDFs are generated in the browser

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

The Document Hub issues payslips, letters, vouchers, invoices and quotations as PDFs. Building a PDF with embedded fonts and a letterhead takes far more than 10 ms of CPU, so it cannot run in a free Worker.

## Decision

The issuer's browser renders the PDF from the entity template and the data returned by the API, then uploads it to R2 through a short-lived signed URL. The API then:

1. Checks the upload exists and matches the expected size.
2. Stores the file's SHA-256 hash with the document record.
3. Assigns the reference number and marks the document as issued and locked.

## Consequences

- No server CPU is used for PDFs.
- The stored hash makes later tampering detectable, and the QR verification page can confirm a file is genuine.
- Templates live in `packages/document-templates` and are shared by preview and final render, so the preview always matches the issued file.
