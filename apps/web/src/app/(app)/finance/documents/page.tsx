"use client";

import { Suspense } from "react";
import FinanceDocumentsPage from "@/modules/finance/pages/finance-documents-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading finance documents" />}>
      <FinanceDocumentsPage />
    </Suspense>
  );
}
