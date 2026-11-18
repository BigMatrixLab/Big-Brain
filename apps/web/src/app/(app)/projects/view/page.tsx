"use client";

import { Suspense } from "react";
import ProjectPage from "@/modules/projects/pages/project-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading project" />}>
      <ProjectPage />
    </Suspense>
  );
}
