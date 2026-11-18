"use client";

import { Suspense } from "react";
import MeetingPage from "@/modules/meetings/pages/meeting-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading meeting" />}>
      <MeetingPage />
    </Suspense>
  );
}
