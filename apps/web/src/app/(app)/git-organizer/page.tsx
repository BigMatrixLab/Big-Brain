"use client";

import { Suspense } from "react";
import GitOrganizerPage from "@/modules/git-organizer/pages/git-organizer-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading the Git Organizer" />}>
      <GitOrganizerPage />
    </Suspense>
  );
}
