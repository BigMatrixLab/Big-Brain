import { PAPER, PAPER_FONT } from "./paper";

/**
 * Styles for the A4 document page, scoped under `.bbdoc-`. Kept in the template
 * package so preview and print share one source (decision 0005). On screen the
 * page draws its own margins; in print the `@page` margins take over.
 */
const MARGIN = { top: 14, side: 16, bottom: 12 } as const;
const PRINT_HEIGHT_MM = 297 - MARGIN.top - MARGIN.bottom - 1;

export const DOCUMENT_CSS = `
@page { size: A4; margin: ${MARGIN.top}mm ${MARGIN.side}mm ${MARGIN.bottom}mm; }

.bbdoc-page {
  box-sizing: border-box; position: relative; overflow: hidden;
  width: 210mm; height: 297mm; padding: ${MARGIN.top}mm ${MARGIN.side}mm ${MARGIN.bottom}mm;
  display: flex; flex-direction: column;
  background: ${PAPER.paper}; color: ${PAPER.ink};
  font-family: ${PAPER_FONT.body}; font-size: 10.5pt; line-height: 1.55; font-weight: 400;
  text-align: left; letter-spacing: normal; text-transform: none;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.bbdoc-page *, .bbdoc-page *::before, .bbdoc-page *::after { box-sizing: border-box; }
.bbdoc-page p, .bbdoc-page h1, .bbdoc-page h2, .bbdoc-page h3 { margin: 0; }

.bbdoc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8mm; padding-bottom: 5mm; border-bottom: 0.6mm solid ${PAPER.brand}; }
.bbdoc-brand { display: flex; gap: 4mm; align-items: center; min-width: 0; }
.bbdoc-mark { flex: none; width: 14mm; height: 14mm; display: grid; place-items: center; border-radius: 2.5mm; font-weight: 700; font-size: 10.5pt; letter-spacing: 0.04em; line-height: 1; }
.bbdoc-mark--solid { background: ${PAPER.brand}; color: ${PAPER.ink}; }
.bbdoc-mark--outline { border: 0.6mm solid ${PAPER.brand}; color: ${PAPER.brandText}; }
.bbdoc-name { font-size: 16pt; font-weight: 700; line-height: 1.2; }
.bbdoc-tagline { color: ${PAPER.muted}; font-size: 9pt; }
.bbdoc-contact { flex: none; text-align: right; font-size: 8.5pt; line-height: 1.5; color: ${PAPER.muted}; }

.bbdoc-meta { display: flex; justify-content: space-between; gap: 6mm; margin-top: 7mm; font-size: 9.5pt; }
.bbdoc-meta-label { color: ${PAPER.muted}; margin-right: 1.5mm; }
.bbdoc-mono { font-family: ${PAPER_FONT.mono}; font-variant-numeric: tabular-nums; font-size: 0.92em; }

.bbdoc-page .bbdoc-title { margin-top: 9mm; margin-bottom: 5mm; font-size: 12.5pt; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.bbdoc-page .bbdoc-subtitle { margin-top: -3.5mm; margin-bottom: 5mm; color: ${PAPER.muted}; }
.bbdoc-body { flex: 1 1 auto; min-height: 0; }
.bbdoc-body p { margin-bottom: 3.5mm; }
.bbdoc-page .bbdoc-addressee { margin-bottom: 5mm; }

.bbdoc-terms { width: 100%; border-collapse: collapse; margin: 1mm 0 5mm; font-size: 10pt; }
.bbdoc-terms th, .bbdoc-terms td { text-align: left; padding: 1.8mm 3mm; border-bottom: 0.2mm solid ${PAPER.rule}; vertical-align: top; }
.bbdoc-terms th { width: 42%; color: ${PAPER.muted}; font-weight: 500; }
.bbdoc-terms thead th { background: ${PAPER.tint}; color: ${PAPER.ink}; font-weight: 600; }
.bbdoc-terms .bbdoc-num { font-family: ${PAPER_FONT.mono}; font-variant-numeric: tabular-nums; font-size: 9.5pt; }
.bbdoc-amounts .bbdoc-num, .bbdoc-amounts thead th:last-child { text-align: right; }
.bbdoc-terms .bbdoc-total th, .bbdoc-terms .bbdoc-total td { font-weight: 700; color: ${PAPER.ink}; border-bottom: 0.4mm solid ${PAPER.ink}; }

.bbdoc-sign { margin-top: 9mm; }
.bbdoc-sign-line { width: 58mm; height: 14mm; border-bottom: 0.3mm solid ${PAPER.ink}; margin: 2mm 0; }
.bbdoc-sign-name { font-weight: 600; }
.bbdoc-sign-meta { color: ${PAPER.muted}; font-size: 9.5pt; }

.bbdoc-foot { display: flex; gap: 5mm; align-items: flex-end; margin-top: 6mm; padding-top: 4mm; border-top: 0.2mm solid ${PAPER.rule}; font-size: 8pt; line-height: 1.45; color: ${PAPER.muted}; }
.bbdoc-foot-text { flex: 1 1 auto; min-width: 0; }
.bbdoc-foot-strong { color: ${PAPER.ink}; font-weight: 600; }
.bbdoc-qr { flex: none; display: block; }
.bbdoc-qr-empty { flex: none; width: 22mm; height: 22mm; display: grid; place-items: center; padding: 2mm; border: 0.3mm dashed ${PAPER.rule}; text-align: center; font-size: 7pt; line-height: 1.3; }

.bbdoc-watermark { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.bbdoc-watermark > span { display: flex; flex-direction: column; align-items: center; transform: rotate(-28deg); color: ${PAPER.watermark}; }
.bbdoc-watermark strong { font-size: 76pt; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; line-height: 1; }
.bbdoc-watermark small { font-size: 14pt; font-weight: 600; letter-spacing: 0.04em; }
.bbdoc-watermark--revoked > span { color: ${PAPER.watermarkRevoked}; }
.bbdoc-revoked-note { color: ${PAPER.revoked}; font-weight: 600; }

@media print {
  html, body { background: ${PAPER.paper} !important; margin: 0 !important; padding: 0 !important; }
  .bbdoc-page { width: 100%; height: ${PRINT_HEIGHT_MM}mm; padding: 0; box-shadow: none !important; break-inside: avoid; break-after: avoid; }
}
`;
