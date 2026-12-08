"use client";

import { FolderTree, Table2 } from "lucide-react";
import { SegmentedControl } from "@big-brain/ui";
import type { DocumentsLayout } from "../../lib/explorer";

/** Table or Explorer: the same documents, shown either way, switchable at any time. */
export function LayoutSwitch({ layout, onChange }: { layout: DocumentsLayout; onChange: (next: DocumentsLayout) => void }) {
  return (
    <SegmentedControl<DocumentsLayout>
      label="Documents layout"
      value={layout}
      onValueChange={onChange}
      options={[
        { value: "table", label: "Table", icon: Table2 },
        { value: "explorer", label: "Explorer", icon: FolderTree },
      ]}
    />
  );
}
