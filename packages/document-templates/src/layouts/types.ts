import type { ReactNode } from "react";
import type { DocumentRenderData, Letterhead } from "../letterhead-types";

export interface LayoutProps {
  data: DocumentRenderData;
  letterhead: Letterhead;
}

/** One document type's body. The shared page draws the letterhead, title, signature and footer around it. */
export interface DocumentLayout {
  Body: (props: LayoutProps) => ReactNode;
  /** Line under the title, such as the pay month. */
  subtitle?: (props: LayoutProps) => string | null;
  /** Shows the signatory's signature block. Payslips are valid without one. */
  signed: boolean;
}
