"use client";

import { Suspense } from "react";
import FundTrackerPage from "@/modules/fund-tracker/pages/fund-tracker-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading the Fund tracker" />}>
      <FundTrackerPage />
    </Suspense>
  );
}
