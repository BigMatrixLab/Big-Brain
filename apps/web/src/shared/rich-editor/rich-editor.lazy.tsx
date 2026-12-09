"use client";

import dynamic from "next/dynamic";
import type { RichEditorProps } from "./rich-editor";

function EditorSkeleton({ className }: { className?: string }) {
  return <div className={`bb-rich bb-rich--loading ${className ?? ""}`.trim()} role="status" aria-label="Loading editor">
      <span className="bb-mdoc__skeleton" />
      <span className="bb-mdoc__skeleton" />
      <span className="bb-mdoc__skeleton" />
    </div>;
}

/** The editor is a separate chunk (about 150 KB gzipped), loaded only when a note is opened for editing. */
export const LazyRichEditor = dynamic<RichEditorProps>(() => import("./rich-editor").then((m) => m.RichEditor), {
  ssr: false,
  loading: () => <EditorSkeleton />,
});
