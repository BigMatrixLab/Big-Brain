"use client";

import { Suspense } from "react";
import ApprovalsPage from "@/modules/approvals/pages/approvals-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading Approvals" />}>
      <ApprovalsPage />
    </Suspense>
  );
}
