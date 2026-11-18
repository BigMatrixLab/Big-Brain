"use client";

import { Suspense } from "react";
import FundSheetPage from "@/modules/finance/pages/fund-sheet-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading the fund sheet" />}>
      <FundSheetPage />
    </Suspense>
  );
}
