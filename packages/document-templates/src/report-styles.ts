import { PAPER, PAPER_FONT } from "./paper";

/*
 * Styles for multi-page reports (fund sheets and the finance overview), scoped under `.bbrep-`.
 * Unlike a document, a report flows over as many A4 pages as it needs: tables repeat their
 * header row on each page and rows never split. On screen the page draws its own margins;
 * in print the `@page` margins take over.
 */
export const REPORT_MARGIN_MM = 12;

export function reportPageRule(orientation: "portrait" | "landscape"): string {
  return `@page { size: A4 ${orientation}; margin: ${REPORT_MARGIN_MM}mm; }`;
}

export const REPORT_CSS = `
.bbrep {
  box-sizing: border-box; width: 210mm; min-height: 297mm; padding: ${REPORT_MARGIN_MM}mm;
  background: ${PAPER.paper}; color: ${PAPER.ink};
  font-family: ${PAPER_FONT.body}; font-size: 9pt; line-height: 1.45; font-weight: 400;
  text-align: left; letter-spacing: normal; text-transform: none;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.bbrep--landscape { width: 297mm; min-height: 210mm; }
.bbrep *, .bbrep *::before, .bbrep *::after { box-sizing: border-box; }
.bbrep p, .bbrep h1, .bbrep h2, .bbrep h3 { margin: 0; }

.bbrep-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8mm; padding-bottom: 4mm; border-bottom: 0.6mm solid ${PAPER.brand}; }
.bbrep-brand { display: flex; gap: 4mm; align-items: center; min-width: 0; }
.bbrep-mark { flex: none; width: 12mm; height: 12mm; display: grid; place-items: center; border-radius: 2.5mm; font-weight: 700; font-size: 9.5pt; letter-spacing: 0.04em; line-height: 1; }
.bbrep-mark--solid { background: ${PAPER.brand}; color: ${PAPER.ink}; }
.bbrep-mark--outline { border: 0.6mm solid ${PAPER.brand}; color: ${PAPER.brandText}; }
.bbrep-name { font-size: 14pt; font-weight: 700; line-height: 1.2; }
.bbrep-tagline { color: ${PAPER.muted}; font-size: 8.5pt; }
.bbrep-contact { flex: none; text-align: right; font-size: 8pt; line-height: 1.5; color: ${PAPER.muted}; }

.bbrep .bbrep-title { margin-top: 6mm; font-size: 15pt; font-weight: 700; line-height: 1.25; }
.bbrep-meta { margin-top: 1.5mm; color: ${PAPER.muted}; font-size: 8.5pt; }

.bbrep-section { margin-top: 6mm; }
.bbrep .bbrep-section-title { margin-bottom: 2mm; font-size: 10.5pt; font-weight: 700; break-after: avoid; page-break-after: avoid; }

.bbrep-table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
.bbrep-table thead { display: table-header-group; }
.bbrep-table tr { break-inside: avoid; page-break-inside: avoid; }
.bbrep-table th, .bbrep-table td { text-align: left; padding: 1.4mm 2mm; border-bottom: 0.2mm solid ${PAPER.rule}; vertical-align: top; }
.bbrep-table thead th { background: ${PAPER.tint}; font-weight: 600; }
.bbrep-table .bbrep-num { text-align: right; font-family: ${PAPER_FONT.mono}; font-variant-numeric: tabular-nums; font-size: 8pt; white-space: nowrap; }
.bbrep-table thead .bbrep-num { font-family: ${PAPER_FONT.body}; font-size: 8.5pt; }
.bbrep-table .bbrep-total td { font-weight: 700; border-top: 0.4mm solid ${PAPER.ink}; border-bottom: 0; }
.bbrep-table .bbrep-nowrap { white-space: nowrap; }
.bbrep-table .bbrep-struck td { text-decoration: line-through; color: ${PAPER.muted}; }

.bbrep-split { display: grid; grid-template-columns: 3fr 2fr; gap: 6mm; margin-top: 5mm; }
.bbrep-kv { width: 100%; border-collapse: collapse; font-size: 9pt; }
.bbrep-kv th, .bbrep-kv td { text-align: left; padding: 1.3mm 0; border-bottom: 0.2mm solid ${PAPER.rule}; vertical-align: top; }
.bbrep-kv th { width: 42%; padding-right: 3mm; color: ${PAPER.muted}; font-weight: 500; }
.bbrep-kv--figures th { width: auto; }
.bbrep-kv--figures td { text-align: right; white-space: nowrap; }
.bbrep-kv .bbrep-num { text-align: right; font-family: ${PAPER_FONT.mono}; font-variant-numeric: tabular-nums; font-size: 8.5pt; }

.bbrep-figures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; margin-top: 5mm; }
.bbrep--landscape .bbrep-figures { grid-template-columns: repeat(6, 1fr); }
.bbrep-figure { border: 0.2mm solid ${PAPER.rule}; border-radius: 2mm; padding: 2.5mm 3mm; break-inside: avoid; }
.bbrep-figure-label { font-size: 8pt; font-weight: 600; }
.bbrep-figure-value { margin-top: 1mm; font-family: ${PAPER_FONT.mono}; font-variant-numeric: tabular-nums; font-size: 10.5pt; font-weight: 700; white-space: nowrap; }
.bbrep-figure-caption { margin-top: 0.5mm; font-size: 7.5pt; color: ${PAPER.muted}; }

.bbrep-note { margin-top: 2mm; color: ${PAPER.muted}; font-size: 8pt; }
.bbrep-foot { margin-top: 8mm; padding-top: 3mm; border-top: 0.2mm solid ${PAPER.rule}; font-size: 7.5pt; line-height: 1.45; color: ${PAPER.muted}; break-inside: avoid; }

@media print {
  html, body { background: ${PAPER.paper} !important; margin: 0 !important; padding: 0 !important; }
  .bbrep, .bbrep--landscape { width: auto; min-height: 0; padding: 0; box-shadow: none !important; }
}
`;
