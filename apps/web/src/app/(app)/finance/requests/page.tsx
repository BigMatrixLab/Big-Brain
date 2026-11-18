"use client";

import { Suspense } from "react";
import ExpenseRequestsPage from "@/modules/finance/pages/expense-requests-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading expense requests" />}>
      <ExpenseRequestsPage />
    </Suspense>
  );
}
