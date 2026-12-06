import type { ReactNode } from "react";

/** The look of the page around the body: title size and alignment, spacing. */
export type DocumentKind = "letter" | "certificate" | "finance" | "payslip";

/**
 * One document type's body. The shared page draws the letterhead, reference and date, title and the
 * verify row around it; the body draws its own text, tables and signatures with the blocks in
 * `../blocks`, reading the document from context.
 */
export interface DocumentLayout {
  kind: DocumentKind;
  /** Shows the "To" block (name and position) above the title, for letters addressed to the person. */
  to?: boolean;
  Body: () => ReactNode;
  /** Line under the title, such as the pay month. */
  subtitle?: () => ReactNode;
}
