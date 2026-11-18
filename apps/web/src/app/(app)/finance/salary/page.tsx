"use client";

import { Suspense } from "react";
import SalaryPage from "@/modules/finance/pages/salary-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading your salary" />}>
      <SalaryPage />
    </Suspense>
  );
}
