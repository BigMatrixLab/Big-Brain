"use client";

import type { Editor } from "@tiptap/core";
import { LayoutGrid } from "lucide-react";
import { IconButton, Menu, type MenuEntry } from "@big-brain/ui";

/** Row and column actions, shown while the caret is inside a table. */
export function TableMenu({ editor }: { editor: Editor }) {
  const run = (fn: (chain: ReturnType<Editor["chain"]>) => { run: () => boolean }) => () => {
    fn(editor.chain().focus()).run();
  };
  const items: MenuEntry[] = [
    { id: "row-before", label: "Add row above", onSelect: run((c) => c.addRowBefore()) },
    { id: "row-after", label: "Add row below", onSelect: run((c) => c.addRowAfter()) },
    { id: "col-before", label: "Add column before", onSelect: run((c) => c.addColumnBefore()) },
    { id: "col-after", label: "Add column after", onSelect: run((c) => c.addColumnAfter()) },
    { kind: "separator", id: "sep" },
    { id: "row-delete", label: "Delete row", onSelect: run((c) => c.deleteRow()) },
    { id: "col-delete", label: "Delete column", onSelect: run((c) => c.deleteColumn()) },
    { id: "table-delete", label: "Delete table", danger: true, onSelect: run((c) => c.deleteTable()) },
  ];
  return (
    <Menu
      label="Table options"
      items={items}
      trigger={<IconButton label="Table options" icon={LayoutGrid} size="sm" pressed onMouseDown={(e) => e.preventDefault()} />}
    />
  );
}
