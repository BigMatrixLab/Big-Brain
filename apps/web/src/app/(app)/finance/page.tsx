"use client";

import { Suspense } from "react";
import FinanceOverviewPage from "@/modules/finance/pages/finance-overview-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading Finance" />}>
      <FinanceOverviewPage />
    </Suspense>
  );
}
