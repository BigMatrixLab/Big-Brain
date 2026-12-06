// Entity letterheads and document layouts (decision 0005). Rendered in the browser for the edit form,
// the preview and the PDF download.
export { DocumentPage, DocumentStyles, LETTERHEADS, verifyHost, type DocumentPageProps } from "./document-page";
export { EntityMark, type EntityMarkProps } from "./entity-mark";
export { QrCode, qrPath, type QrCodeProps } from "./qr-code";
export { DOCUMENT_CSS } from "./styles";
export { DOCUMENT_LAYOUTS, payslipTotals, type DocumentKind, type DocumentLayout } from "./layouts";
export { formatDocDate, formatLetterDate, formatMonth } from "./format";
export { optionOn, textFor, type DocumentEditor } from "./edit";
export type { DocumentRenderData, DocumentRenderStatus, Letterhead } from "./letterhead-types";

/** A4 in CSS pixels at 96 dpi, for scaling previews: 210 x 297 mm. */
export const A4_PX = { width: 793.7, height: 1122.5 } as const;
