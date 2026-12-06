# 0020. Document PDFs are drawn in the browser and saved as files

- **Status:** Accepted, refines 0005
- **Date:** 2026-12-06

## Context

Decision 0005 keeps PDF work in the browser. The first build used the browser's print dialog for that: Download PDF opened a print view and asked people to pick "Save as PDF", set margins and turn headers off. People expect Download to download. Issuers also asked to edit every word of a letter on the page itself, not in a form beside it.

## Decision

1. The issue form shows the document page itself. Every run of template text and every field is edited where it sits (`contentEditable`, plus native date pickers). The issuer's wording is stored with the document as `t:` fields and page options (VAT, the NSU seal) as `o:` fields, so the issued document renders exactly as edited.
2. Download PDF draws the page in the browser and saves a file. `packages/document-templates` renders the page off screen, draws it to a canvas at about 288 dpi with `html-to-image`, and writes a one-page A4 PDF with a small writer of our own: the JPEG of the page, an invisible text layer so the PDF can be searched and copied, and a link on the verify QR code. The file is saved through a blob link with the `download` attribute. No print dialog and no new tab.
3. Only the document fonts (Inter, Inter Tight, JetBrains Mono, Noto Sans Bengali) are embedded in the drawing, once per session.
4. The document view keeps a secondary Print button for people who want paper.

## Consequences

- One click gives a real PDF named after the document and its reference ("Salary certificate BMS-HR-2026-0137.pdf").
- Still no server CPU: the Worker only returns the document's data.
- A page is about 300 to 600 KB because it is an image. Text stays selectable through the invisible layer, which uses Helvetica, so copied text can differ slightly in spacing from what is drawn. The taka sign copies as "Tk".
- A document must fit on one A4 page. The edit form warns and blocks Continue when the body runs past the page.
- New dependency: `html-to-image` (pinned, MIT).
