# Document templates

Entity letterheads and document layouts for the Document Hub. The browser renders a document as an A4 HTML page and the print dialog saves it as a PDF (decision 0005), so the issue preview and the issued file come from the same code.

- `src/solutions/letterhead.ts`, `src/lab/letterhead.ts`: each entity's letterhead (legal name, mark, address, contact). **These are placeholders** until the Solutions and Lab brand files arrive (HANDOFF.md, "Still open"). Replace the values there; the layout reads only those objects.
- `src/layouts/`: the body of each document type (offer, appointment and release letters; experience, salary, employment and internship certificates; no-objection letter; payslip).
- `src/document-page.tsx`: the shared A4 page: letterhead, reference and date, title, body, signature block, and a footer with the reference number, issue date and a QR code that opens `/verify/?ref=`.
- `src/styles.ts`: the page CSS with `@page` margins, scoped under `.bbdoc-`.
- `src/paper.ts`: paper colours and fonts. Documents look the same in every app theme, so this is the one place document colours are written as values.
- `src/qr-code.tsx`: QR codes drawn as inline SVG with the `qrcode` package.

Still to come: payment vouchers, invoices, quotations and notices (not tied to a person), signature images, and uploading the PDF with its SHA-256 hash once the API exists.
