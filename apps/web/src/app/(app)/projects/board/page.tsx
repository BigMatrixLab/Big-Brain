"use client";

import { Suspense } from "react";
import BoardPage from "@/modules/projects/pages/board-page";
import { PageSkeleton } from "@/shell/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton label="Loading board" />}>
      <BoardPage />
    </Suspense>
  );
}
