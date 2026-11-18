"use client";

import { Suspense } from "react";
import MeetingsPage from "@/modules/meetings/pages/meetings-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading meetings" />}>
      <MeetingsPage />
    </Suspense>
  );
}
