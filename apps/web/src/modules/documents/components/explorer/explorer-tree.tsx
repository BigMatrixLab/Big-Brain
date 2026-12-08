"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Files, Folder, FolderOpen } from "lucide-react";
import type { ExplorerFolder, ExplorerShareOwner, ExplorerView } from "@big-brain/types";
import { Avatar, cx } from "@big-brain/ui";
import { folderTrail, useDropTarget, type DragPayload } from "../../lib/explorer";

export interface ExplorerTreeProps {
  view: ExplorerView;
  sharedOwners: ExplorerShareOwner[];
  /** Open somebody's explorer (null: your own) at a folder (null: the top level). */
  onOpen: (ownerId: string | null, folderId: string | null) => void;
  /** Documents or a folder dropped on a folder of your own explorer. */
  onDropTo: (folderId: string | null, payload: DragPayload) => void;
}

interface RowProps {
  depth: number;
  active: boolean;
  icon: ReactNode;
  label: string;
  count?: number;
  toggle?: { open: boolean; onToggle: () => void; label: string };
  onOpen: () => void;
  dropTarget?: (payload: DragPayload) => void;
}

function Row({ depth, active, icon, label, count, toggle, onOpen, dropTarget }: RowProps) {
  const { props, over } = useDropTarget(!!dropTarget, (payload) => dropTarget?.(payload));
  return (
    <div className={cx("bb-xtree__row", active && "is-active", over && "is-over")} style={{ paddingLeft: 4 + depth * 14 }} {...props}>
      {toggle ? (
        <button type="button" className="bb-xtree__chev" aria-label={toggle.label} aria-expanded={toggle.open} onClick={toggle.onToggle}>
          <ChevronRight className={cx("bb-ico", toggle.open && "is-open")} aria-hidden />
        </button>
      ) : (
        <span className="bb-xtree__chev is-blank" aria-hidden />
      )}
      <button type="button" className="bb-xtree__btn" aria-current={active ? "true" : undefined} onClick={onOpen}>
        {icon}
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        {count ? <span className="bb-hubrail__count">{count}</span> : null}
      </button>
    </div>
  );
}

/** Your explorer and the explorers shared with you, with the open one's folders under it. */
export function ExplorerTree({ view, sharedOwners, onOpen, onDropTo }: ExplorerTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const ownerId = view.owner.id;
  // The path to the open folder is always open.
  useEffect(() => {
    const path = folderTrail(view.folders, view.folderId).map((f) => f.id);
    if (path.length) setExpanded((current) => (path.every((id) => current.has(id)) ? current : new Set([...current, ...path])));
  }, [view.folders, view.folderId]);
  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const branch = (parentId: string | null, depth: number, owner: string | null): ReactNode => {
    const folders = view.folders.filter((f: ExplorerFolder) => f.parentId === parentId);
    if (folders.length === 0) return null;
    return (
      <ul className="bb-xtree__list">
        {folders.map((f) => {
          const open = expanded.has(f.id);
          const active = view.folderId === f.id;
          return (
            <li key={f.id}>
              <Row
                depth={depth}
                active={active}
                icon={active || open ? <FolderOpen className="bb-ico" aria-hidden /> : <Folder className="bb-ico" aria-hidden />}
                label={f.name}
                count={f.itemCount}
                toggle={f.folderCount > 0 ? { open, onToggle: () => toggle(f.id), label: `${open ? "Collapse" : "Expand"} ${f.name}` } : undefined}
                onOpen={() => onOpen(owner, f.id)}
                dropTarget={view.readOnly ? undefined : (payload) => onDropTo(f.id, payload)}
              />
              {open ? branch(f.id, depth + 1, owner) : null}
            </li>
          );
        })}
      </ul>
    );
  };

  const mine = !view.readOnly;
  return (
    <nav className="bb-xtree" aria-label="Folders">
      <ul className="bb-xtree__list">
        <li>
          <Row
            depth={0}
            active={mine && view.folderId === null}
            icon={<Files className="bb-ico" aria-hidden />}
            label="My documents"
            onOpen={() => onOpen(null, null)}
            dropTarget={mine ? (payload) => onDropTo(null, payload) : undefined}
          />
          {mine ? branch(null, 1, null) : null}
        </li>
      </ul>
      {sharedOwners.length > 0 ? (
        <>
          <h2 className="bb-label bb-xtree__head">Shared with me</h2>
          <ul className="bb-xtree__list">
            {sharedOwners.map(({ person }) => {
              const here = view.readOnly && ownerId === person.id;
              return (
                <li key={person.id}>
                  <Row
                    depth={0}
                    active={here && view.folderId === null}
                    icon={<Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="sm" />}
                    label={person.name}
                    onOpen={() => onOpen(person.id, null)}
                  />
                  {here ? branch(null, 1, person.id) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </nav>
  );
}
