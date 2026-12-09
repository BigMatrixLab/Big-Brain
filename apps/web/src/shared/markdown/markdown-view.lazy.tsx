"use client";

import dynamic from "next/dynamic";

function MarkdownSkeleton() {
  return (
    <div className="bb-mdoc bb-mdoc--loading" role="status" aria-label="Loading note">
      <span className="bb-mdoc__skeleton" />
      <span className="bb-mdoc__skeleton" />
      <span className="bb-mdoc__skeleton" />
      <span className="bb-mdoc__skeleton" />
    </div>
  );
}

/** MarkdownView loaded on demand, so the Markdown parser stays out of the first bundle. */
export const LazyMarkdownView = dynamic(() => import("./markdown-view").then((m) => m.MarkdownView), {
  ssr: false,
  loading: () => <MarkdownSkeleton />,
});
