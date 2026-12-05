"use client";

import { useState, type ReactNode } from "react";
import { Archive, Check, Ellipsis, FilePen, Files, Folder, FolderPlus, Lock, Pencil, Tag, Timer, Undo2, UserRound, X } from "lucide-react";
import type { DocumentCategory, HubCounts, HubView } from "@big-brain/types";
import type { LucideIcon } from "lucide-react";
import { Button, cx, IconButton, Menu, useToast, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { VIEW_LABEL } from "../lib/hub";

export interface HubRailProps {
  counts: HubCounts | null;
  categories: DocumentCategory[];
  superadmin: boolean;
  view: HubView;
  categoryId?: string;
  personId?: string;
  tag?: string;
  onView: (view: HubView) => void;
  onCategory: (id: string | null) => void;
  onPerson: (id: string | null) => void;
  onTag: (tag: string | null) => void;
  /** A category was added, renamed or retired. */
  onCategoriesChanged: () => void;
}

const VIEW_ICON: Record<HubView, LucideIcon> = { all: Files, drafts: FilePen, expiring: Timer, confidential: Lock, archived: Archive };

function RailItem({
  icon: Icon,
  label,
  count,
  active,
  onClick,
  tone,
  indent,
  trailing,
}: {
  icon: LucideIcon;
  label: ReactNode;
  count?: number;
  active: boolean;
  onClick: () => void;
  tone?: "attention";
  indent?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <li className={cx("bb-hubrail__item group/rail", indent && "is-sub", active && "is-active")}>
      <button type="button" className="bb-hubrail__btn" aria-current={active ? "true" : undefined} onClick={onClick}>
        <Icon className={cx("bb-ico", tone === "attention" && "text-attention")} aria-hidden />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        {count !== undefined ? <span className={cx("bb-hubrail__count", tone === "attention" && count > 0 && "is-attention")}>{count}</span> : null}
      </button>
      {trailing}
    </li>
  );
}

function Heading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="bb-hubrail__head">
      <h2 className="bb-label m-0">{children}</h2>
      {action}
    </div>
  );
}

/** Add or rename a category inline. */
function NameForm({ initial, label, onSave, onCancel }: { initial: string; label: string; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const save = async () => {
    if (!name.trim()) return setError("Name the category.");
    setBusy(true);
    try {
      await onSave(name.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Not saved.");
      setBusy(false);
    }
  };
  return (
    <li className="bb-hubrail__form">
      <form
        className="flex items-start gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <input
            className="bb-input h-8 w-full"
            aria-label={label}
            placeholder={label}
            value={name}
            maxLength={60}
            autoFocus
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setName(e.target.value);
              setError(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                onCancel();
              }
            }}
          />
          {error ? (
            <span className="bb-field__error" role="alert">
              {error}
            </span>
          ) : null}
        </span>
        <IconButton label="Save" tooltip="Save" icon={Check} size="sm" type="submit" disabled={busy} />
        <IconButton label="Cancel" tooltip="Cancel" icon={X} size="sm" onClick={onCancel} />
      </form>
    </li>
  );
}

/** The Hub's left rail: views, categories (with one level of sub-categories), people and tags, each with a count. */
export function HubRail({ counts, categories, superadmin, view, categoryId, personId, tag, onView, onCategory, onPerson, onTag, onCategoriesChanged }: HubRailProps) {
  const { toast } = useToast();
  const [editing, setEditing] = useState<{ mode: "new" | "rename" | "sub"; id?: string } | null>(null);
  const [showRetired, setShowRetired] = useState(false);
  const [allPeople, setAllPeople] = useState(false);
  const views: HubView[] = superadmin ? ["all", "drafts", "expiring", "confidential", "archived"] : ["all", "drafts", "expiring", "archived"];
  const countOf = (v: HubView) => (counts ? counts[v] : undefined);
  const top = categories.filter((c) => !c.parentId && (showRetired || !c.retired)).sort((a, b) => a.position - b.position);
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id && (showRetired || !c.retired)).sort((a, b) => a.position - b.position);
  const retiredCount = categories.filter((c) => c.retired).length;

  const run = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      onCategoriesChanged();
      setEditing(null);
      toast({ title: done });
    } catch (e) {
      toast({ tone: "danger", title: "That did not work", description: e instanceof Error ? e.message : undefined });
      throw e;
    }
  };

  const categoryMenu = (cat: DocumentCategory): MenuEntry[] => [
    { id: "rename", label: "Rename", icon: Pencil, onSelect: () => setEditing({ mode: "rename", id: cat.id }) },
    ...(cat.parentId ? [] : [{ id: "sub", label: "Add a sub-category", icon: FolderPlus, onSelect: () => setEditing({ mode: "sub", id: cat.id }) }]),
    { id: "sep", kind: "separator" },
    cat.retired
      ? { id: "restore", label: "Bring back", icon: Undo2, onSelect: () => void run(() => api.documents.updateCategory(cat.id, { retired: false }), `${cat.name} is back`).catch(() => undefined) }
      : {
          id: "retire",
          label: "Retire",
          icon: Archive,
          onSelect: () =>
            void run(() => api.documents.updateCategory(cat.id, { retired: true }), `${cat.name} retired. Its documents stay where they are.`).catch(() => undefined),
        },
  ];

  const renderCategory = (cat: DocumentCategory, sub = false): ReactNode => {
    if (editing?.mode === "rename" && editing.id === cat.id) {
      return (
        <NameForm
          key={cat.id}
          initial={cat.name}
          label={`New name for ${cat.name}`}
          onSave={(name) => run(() => api.documents.updateCategory(cat.id, { name }), "Category renamed")}
          onCancel={() => setEditing(null)}
        />
      );
    }
    return (
      <RailItem
        key={cat.id}
        icon={Folder}
        indent={sub}
        label={
          <>
            {cat.name}
            {cat.retired ? <span className="bb-muted"> (retired)</span> : null}
          </>
        }
        count={counts?.categories[cat.id] ?? 0}
        active={categoryId === cat.id}
        onClick={() => onCategory(categoryId === cat.id ? null : cat.id)}
        trailing={
          <Menu
            label={`Manage ${cat.name}`}
            align="end"
            items={categoryMenu(cat)}
            trigger={<IconButton label={`Manage ${cat.name}`} tooltip="Manage" icon={Ellipsis} size="sm" className="bb-hubrail__more" />}
          />
        }
      />
    );
  };

  const people = counts?.people ?? [];
  const shownPeople = allPeople ? people : people.slice(0, 8);

  return (
    <nav aria-label="Document Hub" className="bb-hubrail">
      <section>
        <Heading>Views</Heading>
        <ul className="bb-hubrail__list">
          {views.map((v) => (
            <RailItem
              key={v}
              icon={VIEW_ICON[v]}
              label={VIEW_LABEL[v]}
              count={countOf(v)}
              tone={v === "expiring" ? "attention" : undefined}
              active={view === v && !categoryId && !personId && !tag}
              onClick={() => onView(v)}
            />
          ))}
        </ul>
      </section>

      <section>
        <Heading action={<IconButton label="New category" tooltip="New category" icon={FolderPlus} size="sm" onClick={() => setEditing({ mode: "new" })} />}>Categories</Heading>
        <ul className="bb-hubrail__list">
          {top.map((cat) => (
            <li key={cat.id} className="contents">
              <ul className="contents">
                {renderCategory(cat)}
                {childrenOf(cat.id).map((child) => renderCategory(child, true))}
                {editing?.mode === "sub" && editing.id === cat.id ? (
                  <NameForm
                    initial=""
                    label={`Sub-category of ${cat.name}`}
                    onSave={(name) => run(() => api.documents.createCategory({ name, parentId: cat.id }), "Sub-category added")}
                    onCancel={() => setEditing(null)}
                  />
                ) : null}
              </ul>
            </li>
          ))}
          {editing?.mode === "new" ? (
            <NameForm initial="" label="New category" onSave={(name) => run(() => api.documents.createCategory({ name }), "Category added")} onCancel={() => setEditing(null)} />
          ) : null}
        </ul>
        {retiredCount > 0 ? (
          <Button variant="ghost" size="sm" className="mt-1" onClick={() => setShowRetired((s) => !s)}>
            {showRetired ? "Hide retired" : `Show retired (${retiredCount})`}
          </Button>
        ) : null}
      </section>

      {people.length > 0 ? (
        <section>
          <Heading>People</Heading>
          <ul className="bb-hubrail__list">
            {shownPeople.map(({ person, count }) => (
              <RailItem key={person.id} icon={UserRound} label={person.name} count={count} active={personId === person.id} onClick={() => onPerson(personId === person.id ? null : person.id)} />
            ))}
          </ul>
          {people.length > 8 ? (
            <Button variant="ghost" size="sm" className="mt-1" onClick={() => setAllPeople((s) => !s)}>
              {allPeople ? "Show fewer" : `All ${people.length} people`}
            </Button>
          ) : null}
        </section>
      ) : null}

      {counts && counts.tags.length > 0 ? (
        <section>
          <Heading>Tags</Heading>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {counts.tags.slice(0, 16).map(({ tag: t, count }) => (
              <li key={t}>
                <button type="button" className={cx("bb-hubtag", tag === t && "is-active")} aria-pressed={tag === t} onClick={() => onTag(tag === t ? null : t)}>
                  <Tag className="bb-ico" aria-hidden />#{t}
                  <span className="bb-hubrail__count">{count}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </nav>
  );
}
