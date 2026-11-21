"use client";

import { Suspense } from "react";
import FinancePrintPage from "@/modules/finance/pages/finance-print-page";

/** The A4 print view for fund sheet and overview PDFs, outside the app shell so only the report prints. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <FinancePrintPage />
    </Suspense>
  );
}
