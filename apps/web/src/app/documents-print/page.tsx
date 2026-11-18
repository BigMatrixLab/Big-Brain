"use client";

import { Suspense } from "react";
import PrintPage from "@/modules/documents/pages/print-page";

/** The A4 print view for Download PDF, outside the app shell so only the document prints. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <PrintPage />
    </Suspense>
  );
}
