// Entity letterheads and document layouts (decision 0005). Rendered in the browser
// for the issue preview and the print view; the browser's print dialog saves the PDF.
export { DocumentPage, DocumentStyles, LETTERHEADS, verifyHost, type DocumentPageProps } from "./document-page";
export { EntityMark, type EntityMarkProps } from "./entity-mark";
export { QrCode, qrPath, type QrCodeProps } from "./qr-code";
export { DOCUMENT_CSS } from "./styles";
export { DOCUMENT_LAYOUTS, payslipTotals, type DocumentLayout, type LayoutProps } from "./layouts";
export { formatLetterDate, formatMonth } from "./format";
export type { DocumentRenderData, DocumentRenderStatus, Letterhead } from "./letterhead-types";

/** A4 in CSS pixels at 96 dpi, for scaling previews: 210 x 297 mm. */
export const A4_PX = { width: 793.7, height: 1122.5 } as const;
export { NEUTRAL_LETTERHEAD, ReportPage, reportLetterhead, type ReportPageProps } from "./report-page";
export { REPORT_CSS, reportPageRule } from "./report-styles";
