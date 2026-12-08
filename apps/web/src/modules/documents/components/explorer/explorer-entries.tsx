"use client";

import type { CSSProperties, MouseEvent } from "react";
import { Ellipsis, Folder, Lock } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { ExplorerFile, ExplorerFolder } from "@big-brain/types";
import { cx, IconButton, Menu, type MenuEntry } from "@big-brain/ui";
import { fileIcon } from "../../lib/hub";
import { startDrag, useDropTarget, type DragPayload } from "../../lib/explorer";

interface EntryBase {
  menu: MenuEntry[];
  onContext: (event: MouseEvent, items: MenuEntry[]) => void;
}

export function FolderEntry({
  folder,
  canEdit,
  onOpen,
  onDropTo,
  menu,
  onContext,
}: EntryBase & { folder: ExplorerFolder; canEdit: boolean; onOpen: () => void; onDropTo: (payload: DragPayload) => void }) {
  const { props, over } = useDropTarget(canEdit, onDropTo);
  const sub = [folder.folderCount ? `${folder.folderCount} ${folder.folderCount === 1 ? "folder" : "folders"}` : null, `${folder.itemCount} ${folder.itemCount === 1 ? "document" : "documents"}`].filter(Boolean).join(" · ");
  return (
    <li
      className={cx("bb-xentry is-folder", over && "is-over")}
      draggable={canEdit}
      onDragStart={canEdit ? (event) => startDrag(event, { kind: "folder", id: folder.id }) : undefined}
      onContextMenu={(event) => onContext(event, menu)}
      {...props}
    >
      <button type="button" className="bb-xentry__main" onClick={onOpen}>
        <span className="bb-icon-tile" style={{ "--tone": "var(--accent)" } as CSSProperties} aria-hidden>
          <Folder className="bb-ico" aria-hidden />
        </span>
        <span className="bb-xentry__text">
          <span className="bb-xentry__name">{folder.name}</span>
          <span className="bb-muted type-meta bb-xentry__sub">{sub}</span>
        </span>
      </button>
      <EntryMenu label={folder.name} items={menu} />
    </li>
  );
}

export function FileEntry({
  file,
  canEdit,
  onOpen,
  menu,
  onContext,
}: EntryBase & { file: ExplorerFile; canEdit: boolean; onOpen: () => void }) {
  const item = file.item;
  if (file.locked || !item) {
    // Somebody else's explorer: a document the viewer could not open themselves shows as locked, with no title.
    return (
      <li className="bb-xentry is-locked">
        <button type="button" className="bb-xentry__main" aria-disabled="true" onClick={onOpen}>
          <span className="bb-icon-tile" aria-hidden>
            <Lock className="bb-ico" aria-hidden />
          </span>
          <span className="bb-xentry__text">
            <span className="bb-xentry__name">Restricted document</span>
            <span className="bb-muted type-meta bb-xentry__sub">You cannot open this one</span>
          </span>
        </button>
      </li>
    );
  }
  const Icon = fileIcon(item);
  const sub = [item.referenceNumber ?? item.file?.fileName, item.person?.name, formatDate(item.date)].filter(Boolean).join(" · ");
  return (
    <li
      className="bb-xentry"
      draggable={canEdit}
      onDragStart={canEdit ? (event) => startDrag(event, { kind: "files", items: [{ kind: item.kind, id: item.id }] }) : undefined}
      onContextMenu={(event) => onContext(event, menu)}
    >
      <button type="button" className="bb-xentry__main" onClick={onOpen}>
        <span className="bb-icon-tile" style={{ "--tone": item.kind === "library" ? "var(--accent)" : "var(--text-muted)" } as CSSProperties} aria-hidden>
          <Icon className="bb-ico" aria-hidden />
        </span>
        <span className="bb-xentry__text">
          <span className="bb-xentry__name">
            <span className="truncate">{item.title}</span>
            {item.confidential ? <Lock className="bb-ico shrink-0 text-attention" aria-label="Confidential" /> : null}
          </span>
          <span className="bb-muted type-meta bb-xentry__sub">{sub}</span>
        </span>
      </button>
      <EntryMenu label={item.title} items={menu} />
    </li>
  );
}

function EntryMenu({ label, items }: { label: string; items: MenuEntry[] }) {
  if (items.length === 0) return null;
  return (
    <span className="bb-xentry__more">
      <Menu label={`Actions for ${label}`} align="end" items={items} trigger={<IconButton label={`More for ${label}`} tooltip="More" icon={Ellipsis} size="sm" />} />
    </span>
  );
}
