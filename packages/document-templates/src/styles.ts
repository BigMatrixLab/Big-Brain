import { DOCUMENT_ASSETS, PAPER, PAPER_FONT } from "./paper";

/*
 * Styles for the A4 document page, scoped under `.bbdoc-`. The geometry is the company letterhead's
 * (legal_letterhead.py): header 11 mm from the top, 21 mm sides, rule at 38.5 mm, content from 48 mm
 * to 24 mm above the bottom, footer 11 mm up and a 4.2 mm band. Preview, edit mode and the PDF all
 * use these, so what people edit is what they download (decision 0005).
 *
 * Edit-mode styles only mark what can be changed; the PDF is made from the read-only page.
 */
export const DOCUMENT_CSS = `
@font-face { font-family: "Inter Tight"; src: url("${DOCUMENT_ASSETS}/fonts/inter-tight.woff2") format("woff2"); font-weight: 100 900; font-display: block; }
@page { size: A4; margin: 0; }

.bbdoc-page {
  box-sizing: border-box; position: relative; overflow: hidden; flex: none;
  width: 210mm; height: 297mm; background: ${PAPER.paper}; color: ${PAPER.body};
  font-family: ${PAPER_FONT.body}; font-size: 10pt; line-height: 1.6; font-weight: 400;
  text-align: left; letter-spacing: normal; text-transform: none; font-feature-settings: normal;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.bbdoc-page *, .bbdoc-page *::before, .bbdoc-page *::after { box-sizing: border-box; }
:where(.bbdoc-page) :where(p, h1, h2, h3, table, dl, ul) { margin: 0; }
.bbdoc-page strong { color: ${PAPER.ink}; font-weight: 600; }
.bbdoc-mono { font-family: ${PAPER_FONT.mono}; font-variant-numeric: tabular-nums; }
.bbdoc-nb { white-space: nowrap; }

/* ---- Letterhead ---- */
.bbdoc-head { position: absolute; top: 11mm; left: 21mm; right: 21mm; display: flex; justify-content: space-between; align-items: center; gap: 8mm; }
.bbdoc-logo { height: 16mm; width: auto; display: block; }
.bbdoc-contact { margin: 0; padding: 0; list-style: none; text-align: right; }
.bbdoc-contact li { display: flex; justify-content: flex-end; align-items: flex-start; gap: 2.4mm; font-size: 7.6pt; line-height: 1.45; color: ${PAPER.contact}; letter-spacing: .005em; }
.bbdoc-contact li + li { margin-top: 1.1mm; }
.bbdoc-contact svg { flex: none; width: 3.1mm; height: 3.1mm; margin-top: .45mm; }
.bbdoc-rule { position: absolute; top: 38.5mm; left: 21mm; right: 21mm; height: .35mm; background: ${PAPER.rule}; }
.bbdoc-rule::before { content: ""; position: absolute; left: 0; top: -.35mm; width: 16mm; height: 1.05mm; background: var(--bbdoc-accent); }
.bbdoc-foot { position: absolute; left: 21mm; right: 21mm; bottom: 11mm; padding-top: 2.6mm; border-top: .3mm solid ${PAPER.rule}; display: flex; justify-content: space-between; gap: 6mm; font-family: ${PAPER_FONT.mono}; font-size: 6.6pt; letter-spacing: .02em; color: ${PAPER.faint}; }
.bbdoc-foot b { font-weight: 500; color: ${PAPER.contact}; }
.bbdoc-band { position: absolute; left: 0; right: 0; bottom: 0; height: 4.2mm; display: flex; gap: .9mm; }
.bbdoc-band span:first-child { width: 21%; background: var(--bbdoc-accent); }
.bbdoc-band span:last-child { flex: 1; background: var(--bbdoc-band-dark); }

/* ---- Content area ---- */
.bbdoc-content { position: absolute; top: 48mm; bottom: 24mm; left: 21mm; right: 21mm; display: flex; flex-direction: column; }
.bbdoc-body { flex: 1 1 auto; min-height: 0; overflow: hidden; }
.bbdoc-body p { margin-bottom: 7pt; text-align: justify; hyphens: auto; }
.bbdoc-refline { display: flex; justify-content: space-between; gap: 6mm; font-size: 9.5pt; color: ${PAPER.ink}; margin-bottom: 7mm; }
.bbdoc-refline .bbdoc-lbl { color: ${PAPER.muted}; margin-right: 1.5mm; }
.bbdoc-refline .bbdoc-mono { font-size: 9pt; font-weight: 500; }
.bbdoc-to { margin-bottom: 5mm; line-height: 1.5; color: ${PAPER.ink}; }
.bbdoc-to .bbdoc-lbl { color: ${PAPER.muted}; }
.bbdoc-page .bbdoc-title { font-family: ${PAPER_FONT.title}; font-weight: 600; color: ${PAPER.ink}; font-size: 14pt; line-height: 1.2; letter-spacing: -.005em; margin: 1mm 0 5mm; }
.bbdoc-body .bbdoc-subtitle { margin: -3.5mm 0 5mm; color: ${PAPER.muted}; font-size: 10pt; text-align: left; }
.bbdoc-body .bbdoc-addressee { margin-bottom: 4mm; color: ${PAPER.ink}; text-align: left; }
.bbdoc-body .bbdoc-subject { font-weight: 600; color: ${PAPER.ink}; text-align: left; }
.bbdoc-subject .bbdoc-lbl { font-weight: 400; color: ${PAPER.muted}; margin-right: 2mm; }
.bbdoc-body .bbdoc-label { margin-bottom: 1mm; font-weight: 600; color: ${PAPER.ink}; text-align: left; }
.bbdoc-body .bbdoc-pre { white-space: pre-wrap; }
.bbdoc-body .bbdoc-quote { margin: 0 0 7pt 6mm; padding-left: 4mm; border-left: .6mm solid ${PAPER.cell}; color: ${PAPER.ink}; text-align: left; white-space: pre-wrap; }

.bbdoc-terms { width: 100%; border-collapse: collapse; margin: 1mm 0 6mm; font-size: 9.75pt; }
.bbdoc-terms th, .bbdoc-terms td { text-align: left; vertical-align: top; padding: 1.7mm 2mm; border-top: .3mm solid ${PAPER.line}; border-bottom: .3mm solid ${PAPER.line}; }
.bbdoc-terms th { width: 40%; font-weight: 400; color: ${PAPER.muted}; padding-left: 0; }
.bbdoc-terms td { color: ${PAPER.ink}; }
.bbdoc-num { font-family: ${PAPER_FONT.mono}; font-variant-numeric: tabular-nums; font-size: 9.25pt; font-weight: 500; }

.bbdoc-grid { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 0 0 5mm; font-size: 9.5pt; }
.bbdoc-grid th, .bbdoc-grid td { border: .3mm solid ${PAPER.cell}; padding: 1.6mm 2.5mm; text-align: left; vertical-align: top; }
.bbdoc-grid th { width: 18%; font-weight: 500; color: ${PAPER.muted}; }
.bbdoc-grid td { color: ${PAPER.ink}; }

.bbdoc-items { width: 100%; border-collapse: collapse; margin: 0 0 4mm; font-size: 9.25pt; line-height: 1.4; }
.bbdoc-items th, .bbdoc-items td { border: .3mm solid ${PAPER.cell}; padding: 1.5mm 2.2mm; text-align: left; vertical-align: top; }
.bbdoc-items thead th { font-weight: 600; color: ${PAPER.ink}; border-bottom: .5mm solid ${PAPER.ink}; white-space: nowrap; font-size: 8.75pt; }
.bbdoc-items .bbdoc-r { text-align: right; }
.bbdoc-items .bbdoc-sl { width: 8mm; text-align: center; }
.bbdoc-items td.bbdoc-num { font-size: 8.75pt; white-space: nowrap; }
.bbdoc-items tfoot th { text-align: right; font-weight: 500; color: ${PAPER.body}; }
.bbdoc-items tfoot td { font-weight: 600; }
.bbdoc-items tr.bbdoc-total th, .bbdoc-items tr.bbdoc-total td { font-weight: 700; color: ${PAPER.ink}; border-top: .5mm solid ${PAPER.ink}; }
.bbdoc-items tr.bbdoc-sub th, .bbdoc-items tr.bbdoc-sub td { font-weight: 600; }
.bbdoc-items tr.bbdoc-inwords td { text-align: left; font-weight: 400; font-size: 9.25pt; }
.bbdoc-items tr.bbdoc-inwords b { font-weight: 600; margin-right: 2mm; }

.bbdoc-words { margin: 0 0 4mm; font-size: 9.75pt; padding: 1.8mm 0; border-top: .3mm solid ${PAPER.cell}; border-bottom: .3mm solid ${PAPER.cell}; display: flex; flex-wrap: wrap; align-items: baseline; gap: 1mm 6mm; }
.bbdoc-words b { font-weight: 600; color: ${PAPER.ink}; margin-right: 2mm; }
.bbdoc-words--big { padding: 3mm 0; }
.bbdoc-words--big .bbdoc-fig { font-size: 14pt; }
.bbdoc-mode { display: flex; flex-wrap: wrap; align-items: center; gap: 2mm 6mm; margin: 0 0 4mm; font-size: 9.5pt; }
.bbdoc-mode > b { font-weight: 600; color: ${PAPER.ink}; }
.bbdoc-opt { display: inline-flex; align-items: center; gap: 1.8mm; font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; }
.bbdoc-opt .bbdoc-box { width: 3.3mm; height: 3.3mm; border: .3mm solid ${PAPER.body}; position: relative; flex: none; }
.bbdoc-opt.bbdoc-on { color: ${PAPER.ink}; font-weight: 600; }
.bbdoc-opt.bbdoc-on .bbdoc-box::after { content: ""; position: absolute; left: .95mm; top: .15mm; width: .9mm; height: 1.9mm; border: solid ${PAPER.ink}; border-width: 0 .45mm .45mm 0; transform: rotate(45deg); }
.bbdoc-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.bbdoc-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; margin: 0 0 4mm; font-size: 9.75pt; line-height: 1.5; }
.bbdoc-parties > div > b { display: block; font-weight: 600; color: ${PAPER.ink}; margin-bottom: .8mm; }
.bbdoc-parties .bbdoc-line { display: block; }
.bbdoc-bank { margin: 0 0 3mm; font-size: 9.25pt; }
.bbdoc-bank > b { font-weight: 600; color: ${PAPER.ink}; }
.bbdoc-bank dl { display: grid; grid-template-columns: auto 1fr auto 1fr; gap: .4mm 5mm; margin: 1mm 0 1.5mm; }
.bbdoc-bank dt { color: ${PAPER.muted}; } .bbdoc-bank dd { margin: 0; color: ${PAPER.ink}; }
.bbdoc-body .bbdoc-bank p { text-align: left; }

/* ---- Signatures ---- */
.bbdoc-sign { margin-top: 9mm; color: ${PAPER.ink}; }
.bbdoc-body .bbdoc-sign p { margin: 0; text-align: left; }
.bbdoc-sign-space { width: 60mm; height: 13mm; border-bottom: .3mm solid ${PAPER.ink}; margin-bottom: 1.8mm; }
.bbdoc-sign-space { position: relative; }
.bbdoc-signature { position: absolute; left: 0; bottom: .5mm; max-height: 56px; max-width: 100%; object-fit: contain; object-position: left bottom; mix-blend-mode: multiply; }
.bbdoc-sign-name { font-weight: 600; }
.bbdoc-body .bbdoc-sign-meta { font-size: 9.25pt; color: ${PAPER.muted}; }
.bbdoc-sign--short { margin-top: 5mm; }
.bbdoc-sigline { display: grid; grid-template-columns: repeat(var(--bbdoc-cols, 2), 1fr); gap: 12mm; margin-top: 4mm; color: ${PAPER.ink}; }
.bbdoc-sigline .bbdoc-sign-space { width: 100%; max-width: 62mm; height: 11mm; }
.bbdoc-body .bbdoc-sigline p { margin: 0; text-align: left; }
.bbdoc-sigline .bbdoc-lbl { font-size: 9pt; color: ${PAPER.muted}; }
.bbdoc-sigbox { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 6mm; font-size: 8.75pt; line-height: 1.35; }
.bbdoc-sigbox td { border: .3mm solid ${PAPER.box}; padding: 1.8mm 2.2mm; vertical-align: bottom; height: 25mm; }
.bbdoc-sigbox .bbdoc-lbl { display: block; font-weight: 600; color: ${PAPER.ink}; margin-bottom: 11mm; }
.bbdoc-sigbox .bbdoc-nm { display: block; border-top: .3mm solid ${PAPER.box}; padding-top: 1.2mm; color: ${PAPER.ink}; font-weight: 500; min-height: 4.6mm; }
.bbdoc-sigbox .bbdoc-tt { display: block; color: ${PAPER.muted}; }

/* ---- Verify row: QR and reference at the bottom left; the NSU seal on the right ---- */
.bbdoc-verify { flex: none; display: flex; align-items: flex-end; gap: 4mm; margin-top: 3mm; padding-top: 3mm; }
.bbdoc-qr { width: 17mm; height: 17mm; flex: none; display: block; }
.bbdoc-qr-empty { width: 17mm; height: 17mm; flex: none; display: grid; place-items: center; padding: 1mm; border: .3mm dashed ${PAPER.cell}; text-align: center; font-size: 5.6pt; line-height: 1.25; color: ${PAPER.faint}; }
.bbdoc-verify-text { flex: 1; min-width: 0; font-size: 7.6pt; line-height: 1.5; color: ${PAPER.muted}; }
.bbdoc-verify-text b { color: ${PAPER.ink}; font-weight: 600; }
.bbdoc-verify-text .bbdoc-mono { font-size: 7.4pt; color: ${PAPER.ink}; font-weight: 500; }
.bbdoc-revoked-note { color: ${PAPER.revoked}; font-weight: 600; }
.bbdoc-seal { flex: none; height: 19mm; width: auto; display: block; }

/* ---- Kinds ---- */
.bbdoc-kind-certificate .bbdoc-refline { margin-bottom: 14mm; }
.bbdoc-kind-certificate .bbdoc-title { text-align: center; font-size: 20pt; text-decoration: underline; text-decoration-thickness: .35mm; text-underline-offset: 2.2mm; margin-bottom: 12mm; }
.bbdoc-kind-certificate .bbdoc-body p { font-size: 10.5pt; line-height: 1.8; margin-bottom: 9pt; hyphens: manual; }
.bbdoc-kind-certificate .bbdoc-body .bbdoc-addressee { margin-bottom: 6mm; }
.bbdoc-kind-certificate .bbdoc-sign { margin-top: 16mm; }
.bbdoc-kind-certificate .bbdoc-sigline { margin-top: 18mm; gap: 30mm; }
.bbdoc-kind-finance .bbdoc-refline, .bbdoc-kind-payslip .bbdoc-refline { margin-bottom: 6mm; }
.bbdoc-kind-finance .bbdoc-title, .bbdoc-kind-payslip .bbdoc-title { text-align: center; font-size: 15pt; margin-bottom: 4mm; }
.bbdoc-kind-finance .bbdoc-body .bbdoc-subtitle, .bbdoc-kind-payslip .bbdoc-body .bbdoc-subtitle { text-align: center; margin-top: -3mm; }
.bbdoc-kind-finance .bbdoc-body p { font-size: 9.75pt; margin-bottom: 5pt; }
.bbdoc-amounts { width: 100%; border-collapse: collapse; margin: 0 0 6mm; font-size: 9.75pt; }
.bbdoc-amounts th, .bbdoc-amounts td { border: .3mm solid ${PAPER.cell}; padding: 1.8mm 3mm; text-align: left; font-weight: 400; }
.bbdoc-amounts thead th { font-weight: 600; color: ${PAPER.ink}; border-bottom: .5mm solid ${PAPER.ink}; }
.bbdoc-amounts td, .bbdoc-amounts thead th:last-child { text-align: right; }
.bbdoc-amounts tr.bbdoc-sub th, .bbdoc-amounts tr.bbdoc-sub td { font-weight: 600; color: ${PAPER.ink}; }
.bbdoc-amounts tr.bbdoc-total th, .bbdoc-amounts tr.bbdoc-total td { font-weight: 700; color: ${PAPER.ink}; border-top: .5mm solid ${PAPER.ink}; }

/* ---- Watermark ---- */
.bbdoc-watermark { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.bbdoc-watermark > span { display: flex; flex-direction: column; align-items: center; transform: rotate(-28deg); color: ${PAPER.watermark}; }
.bbdoc-watermark strong { font-size: 76pt; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; line-height: 1; color: inherit; }
.bbdoc-watermark small { font-size: 14pt; font-weight: 600; letter-spacing: .04em; }
.bbdoc-watermark--revoked > span { color: ${PAPER.watermarkRevoked}; }

/* ---- Edit mode: what can change is marked; nothing here reaches the PDF ---- */
.bbdoc-ed { outline: none; border-radius: .6mm; box-shadow: inset 0 -.25mm 0 ${PAPER.edit}55; cursor: text; min-width: 2mm; }
.bbdoc-ed:hover { background: ${PAPER.editSoft}; }
.bbdoc-ed:focus, .bbdoc-ed:focus-within { background: ${PAPER.editSoft}; box-shadow: 0 0 0 .5mm ${PAPER.edit}; }
.bbdoc-ed:empty::before { content: attr(data-placeholder); color: ${PAPER.faint}; font-weight: 400; font-style: italic; }
.bbdoc-ed--field { box-shadow: inset 0 -.35mm 0 ${PAPER.edit}; background: ${PAPER.editSoft}; }
.bbdoc-ed--block { display: block; white-space: pre-wrap; }
.bbdoc-ed[aria-multiline="true"] { white-space: pre-wrap; }
.bbdoc-ed[aria-invalid="true"] { box-shadow: 0 0 0 .4mm ${PAPER.error}; background: ${PAPER.errorSoft}; }
.bbdoc-ed-pick { position: relative; display: inline-block; cursor: pointer; }
.bbdoc-ed-pick input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; margin: 0; font: inherit; }
.bbdoc-ed-pick input::-webkit-calendar-picker-indicator { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.bbdoc-ed-ph { color: ${PAPER.faint}; font-weight: 400; font-style: italic; }
.bbdoc-page--editing .bbdoc-opt { cursor: pointer; border-radius: .6mm; padding: .3mm .8mm; margin: -.3mm -.8mm; }
.bbdoc-page--editing .bbdoc-opt:hover { background: ${PAPER.editSoft}; }
.bbdoc-page--editing .bbdoc-opt:focus-visible { outline: none; box-shadow: 0 0 0 .5mm ${PAPER.edit}; }
.bbdoc-ed-row { position: relative; }
.bbdoc-ed-btn { font: 500 7.5pt/1 ${PAPER_FONT.body}; color: ${PAPER.edit}; background: ${PAPER.paper}; border: .25mm solid ${PAPER.edit}88; border-radius: .8mm; padding: 1mm 1.8mm; min-height: 24px; cursor: pointer; display: inline-flex; align-items: center; gap: 1mm; }
.bbdoc-ed-btn:hover { background: ${PAPER.editSoft}; }
.bbdoc-ed-btn:focus-visible { outline: none; box-shadow: 0 0 0 .5mm ${PAPER.edit}; }
.bbdoc-ed-remove { position: absolute; right: -8mm; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; padding: 0; justify-content: center; }
.bbdoc-ed-add { margin: -2.5mm 0 4mm; }
.bbdoc-ed-faded { opacity: .55; }

@media print {
  html, body { background: ${PAPER.paper} !important; margin: 0 !important; padding: 0 !important; }
  .bbdoc-page { box-shadow: none !important; break-inside: avoid; break-after: avoid; }
}
`;
