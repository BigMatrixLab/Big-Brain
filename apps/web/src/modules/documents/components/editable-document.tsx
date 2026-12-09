"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { A4_PX, DocumentPage, type DocumentEditor, type DocumentRenderData } from "@big-brain/document-templates";
import type { DocumentFieldValue, DocumentType } from "@big-brain/types";
import { cx } from "@big-brain/ui";
import { useSignedRenderData } from "../lib/use-signature-url";

export interface EditableDocumentProps {
  data: DocumentRenderData;
  type: DocumentType;
  errors?: Record<string, string>;
  onField: (id: string, value: DocumentFieldValue | undefined) => void;
  onOverflow?: (overflowing: boolean) => void;
  className?: string;
  id?: string;
}

/** Below this the page is too small to edit, so it scrolls sideways instead of shrinking further. */
const MIN_ZOOM = 0.62;

/**
 * The document itself as the edit form: click any word to change it, and fields where they appear.
 * Scaled with CSS zoom (not a transform), so carets, pickers and focus rings stay where they look.
 */
export function EditableDocument({ data: rawData, type, errors, onField, onOverflow, className, id }: EditableDocumentProps) {
  const { data } = useSignedRenderData(rawData);
  const outer = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const measure = () => setZoom(Math.max(MIN_ZOOM, Math.min(1, el.clientWidth / A4_PX.width)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const editor = useMemo<DocumentEditor>(() => ({ fieldDefs: type.fields, setField: onField, errors }), [type.fields, onField, errors]);

  return (
    <div ref={outer} id={id} className={cx("w-full overflow-x-auto", className)}>
      <div
        className="mx-auto w-fit border border-separator shadow-card"
        style={{ zoom: zoom ?? 1, visibility: zoom === null ? "hidden" : undefined }}
      >
        <DocumentPage data={data} headingLevel={3} editor={editor} onOverflow={onOverflow} />
      </div>
    </div>
  );
}
