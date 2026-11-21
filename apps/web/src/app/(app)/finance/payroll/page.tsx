"use client";

import { Suspense } from "react";
import PayrollPage from "@/modules/finance/pages/payroll-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading payroll" />}>
      <PayrollPage />
    </Suspense>
  );
}
