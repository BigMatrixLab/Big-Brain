"use client";

import { Suspense } from "react";
import LeavePage from "@/modules/leave/pages/leave-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading leave" />}>
      <LeavePage />
    </Suspense>
  );
}
