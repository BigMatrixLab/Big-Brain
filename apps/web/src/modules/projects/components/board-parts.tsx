"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Calendar, Gauge, Plus, Tag, Users } from "lucide-react";
import type { Board, Lane } from "@big-brain/types";
import { Avatar, Button, Checkbox, FilterChips, FilterSheet, Menu, Modal, RadioGroup, Radio, SearchField, TextField, type ActiveFilter } from "@big-brain/ui";
import type { BoardFilters, DueFilter } from "../lib/board";
import { PRIORITIES, priorityLabel } from "../lib/priority";

const DUE_OPTIONS: { value: DueFilter; label: string }[] = [
  { value: "any", label: "Any due date" },
  { value: "overdue", label: "Overdue" },
  { value: "soon", label: "Due in the next 7 days" },
  { value: "none", label: "No due date" },
];

const toggle = <T extends string>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Search, Assignee, Label and Due filters, with the active ones as removable chips. */
export function BoardFilterBar({
  board,
  filters,
  onChange,
  viewerId,
  shown,
  total,
  actions,
}: {
  board: Board;
  filters: BoardFilters;
  onChange: (f: BoardFilters) => void;
  viewerId: string;
  shown: number;
  total: number;
  /** Board-level buttons, at the right end of the filter row. */
  actions?: ReactNode;
}) {
  const members = [...board.project.members].sort((a, b) =>
    a.person.id === viewerId ? -1 : b.person.id === viewerId ? 1 : a.person.name.localeCompare(b.person.name),
  );
  const nameOf = (id: string) =>
    id === "unassigned" ? "Nobody" : id === viewerId ? "Me" : (board.project.members.find((m) => m.person.id === id)?.person.name ?? id);

  const active: ActiveFilter[] = [
    ...(filters.search.trim() ? [{ id: "search", field: "Search", value: filters.search.trim() }] : []),
    ...filters.assignees.map((id) => ({ id: `a:${id}`, field: "Assignee", value: nameOf(id), icon: Users })),
    ...filters.priorities.map((p) => ({ id: `p:${p}`, field: "Priority", value: priorityLabel(p), icon: Gauge })),
    ...filters.labels.map((id) => ({ id: `l:${id}`, field: "Label", value: board.labels.find((l) => l.id === id)?.name ?? id, icon: Tag })),
    ...(filters.due !== "any"
      ? [{ id: "due", field: "Due", value: DUE_OPTIONS.find((o) => o.value === filters.due)?.label ?? "", icon: Calendar }]
      : []),
  ];

  const remove = (id: string) => {
    if (id === "search") onChange({ ...filters, search: "" });
    else if (id === "due") onChange({ ...filters, due: "any" });
    else if (id.startsWith("a:")) onChange({ ...filters, assignees: filters.assignees.filter((x) => x !== id.slice(2)) });
    else if (id.startsWith("p:")) onChange({ ...filters, priorities: filters.priorities.filter((x) => x !== id.slice(2)) });
    else if (id.startsWith("l:")) onChange({ ...filters, labels: filters.labels.filter((x) => x !== id.slice(2)) });
  };

  const clearAll = () => onChange({ search: "", assignees: [], priorities: [], labels: [], due: "any" });

  const count = (n: number) => (n ? ` (${n})` : "");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          label="Search cards"
          placeholder="Search cards"
          value={filters.search}
          onValueChange={(search) => onChange({ ...filters, search })}
          className="min-w-0 flex-1 sm:w-60 sm:flex-none"
        />
        <FilterSheet activeCount={active.filter((f) => f.id !== "search").length} onClear={clearAll}>
          <fieldset className="flex flex-col gap-1">
            <legend className="type-label mb-1 text-text-muted">Assignee</legend>
            {members.map((m) => (
              <Checkbox
                key={m.person.id}
                label={m.person.id === viewerId ? `Me (${m.person.name})` : m.person.name}
                checked={filters.assignees.includes(m.person.id)}
                onChange={() => onChange({ ...filters, assignees: toggle(filters.assignees, m.person.id) })}
              />
            ))}
            <Checkbox
              label="Nobody assigned"
              checked={filters.assignees.includes("unassigned")}
              onChange={() => onChange({ ...filters, assignees: toggle(filters.assignees, "unassigned") })}
            />
          </fieldset>
          <fieldset className="flex flex-col gap-1">
            <legend className="type-label mb-1 text-text-muted">Priority</legend>
            {PRIORITIES.map((p) => (
              <Checkbox
                key={p.value}
                label={p.label}
                checked={filters.priorities.includes(p.value)}
                onChange={() => onChange({ ...filters, priorities: toggle(filters.priorities, p.value) })}
              />
            ))}
          </fieldset>
          {board.labels.length > 0 ? (
            <fieldset className="flex flex-col gap-1">
              <legend className="type-label mb-1 text-text-muted">Label</legend>
              {board.labels.map((l) => (
                <Checkbox key={l.id} label={l.name} checked={filters.labels.includes(l.id)} onChange={() => onChange({ ...filters, labels: toggle(filters.labels, l.id) })} />
              ))}
            </fieldset>
          ) : null}
          <RadioGroup legend="Due date" value={filters.due} onValueChange={(v) => onChange({ ...filters, due: v as DueFilter })}>
            {DUE_OPTIONS.map((o) => (
              <Radio key={o.value} value={o.value} label={o.label} />
            ))}
          </RadioGroup>
        </FilterSheet>
        <span className="hidden items-center gap-2 sm:flex">
        <Menu
          label="Filter by assignee"
          searchPlaceholder="Search members"
          items={[
            ...members.map((m) => ({
              id: m.person.id,
              kind: "checkbox" as const,
              label: m.person.id === viewerId ? `Me (${m.person.name})` : m.person.name,
              leading: <Avatar name={m.person.name} src={m.person.avatarUrl} color={m.person.role.color} size="sm" />,
              checked: filters.assignees.includes(m.person.id),
              onSelect: () => onChange({ ...filters, assignees: toggle(filters.assignees, m.person.id) }),
            })),
            {
              id: "unassigned",
              kind: "checkbox" as const,
              label: "Nobody assigned",
              icon: Users,
              checked: filters.assignees.includes("unassigned"),
              onSelect: () => onChange({ ...filters, assignees: toggle(filters.assignees, "unassigned") }),
            },
          ]}
          trigger={
            <Button size="sm" variant="secondary" icon={Users} menu>
              {`Assignee${count(filters.assignees.length)}`}
            </Button>
          }
        />
        <Menu
          label="Filter by priority"
          items={PRIORITIES.map((p) => ({
            id: p.value,
            kind: "checkbox" as const,
            label: p.label,
            checked: filters.priorities.includes(p.value),
            onSelect: () => onChange({ ...filters, priorities: toggle(filters.priorities, p.value) }),
          }))}
          trigger={
            <Button size="sm" variant="secondary" icon={Gauge} menu>
              {`Priority${count(filters.priorities.length)}`}
            </Button>
          }
        />
        {board.labels.length > 0 ? (
          <Menu
            label="Filter by label"
            items={board.labels.map((l) => ({
              id: l.id,
              kind: "checkbox" as const,
              label: l.name,
              leading: <span className="bb-chip__swatch" style={{ ["--chip" as string]: l.color }} aria-hidden />,
              checked: filters.labels.includes(l.id),
              onSelect: () => onChange({ ...filters, labels: toggle(filters.labels, l.id) }),
            }))}
            trigger={
              <Button size="sm" variant="secondary" icon={Tag} menu>
                {`Label${count(filters.labels.length)}`}
              </Button>
            }
          />
        ) : null}
        <Menu
          label="Filter by due date"
          items={DUE_OPTIONS.map((o) => ({
            id: o.value,
            kind: "radio" as const,
            label: o.label,
            checked: filters.due === o.value,
            onSelect: () => onChange({ ...filters, due: o.value }),
          }))}
          trigger={
            <Button size="sm" variant="secondary" icon={Calendar} menu>
              {filters.due === "any" ? "Due" : "Due (1)"}
            </Button>
          }
        />
        </span>
        {active.length > 0 ? (
          <span className="type-meta text-text-muted" role="status">
            Showing {shown} of {total} cards
          </span>
        ) : null}
        {actions ? <span className="flex w-full items-center justify-between gap-2 sm:ml-auto sm:w-auto sm:justify-start">{actions}</span> : null}
      </div>
      <FilterChips
        filters={active}
        onRemove={remove}
        onClearAll={clearAll}
        label="Active card filters"
      />
    </div>
  );
}

/** The "Add lane" button and its dialog. */
export function AddLane({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    setName("");
    setError(undefined);
    window.setTimeout(() => button.current?.focus(), 0);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Type a name for the lane, such as Blocked.");
      return;
    }
    setBusy(true);
    try {
      await onAdd(name.trim());
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lane not added. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* A button at the right end of the filter row; the name is asked in a dialog. */}
      <Button ref={button} size="sm" variant="secondary" icon={Plus} className="whitespace-nowrap" onClick={() => setOpen(true)}>
        Add lane
      </Button>
      {open ? (
        <Modal
          open
          onClose={close}
          title="Add a lane"
          footer={
            <>
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button variant="solid" type="submit" form="add-lane-form" icon={Plus} busy={busy} busyLabel="Adding...">
                Add lane
              </Button>
            </>
          }
        >
          <form id="add-lane-form" onSubmit={submit} noValidate>
            <TextField
              label="Lane name"
              hint="It goes at the right end of the board. You can move it later."
              value={name}
              maxLength={40}
              error={error}
              onValueChange={(v) => {
                setName(v);
                if (error && v.trim()) setError(undefined);
              }}
              data-autofocus
              autoComplete="off"
            />
          </form>
        </Modal>
      ) : null}
    </>
  );
}

export type LaneDialogMode = "rename" | "limit";

/** Rename a lane or set its card limit. */
export function LaneDialog({
  lane,
  mode,
  onClose,
  onSave,
}: {
  lane: Lane;
  mode: LaneDialogMode;
  onClose: () => void;
  onSave: (input: { name?: string; wipLimit?: number | null }) => Promise<void>;
}) {
  const [value, setValue] = useState(mode === "rename" ? lane.name : lane.wipLimit === null ? "" : String(lane.wipLimit));
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  useEffect(() => setError(undefined), [mode]);

  const check = (v: string): string | undefined => {
    if (mode === "rename") return v.trim() ? undefined : "Type a name for the lane.";
    if (v.trim() === "") return undefined;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 99 ? undefined : "Enter a whole number from 1 to 99, or leave it empty for no limit.";
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const err = check(value);
    setError(err);
    if (err) return;
    setBusy(true);
    try {
      await onSave(mode === "rename" ? { name: value.trim() } : { wipLimit: value.trim() === "" ? null : Number(value) });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Not saved. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={mode === "rename" ? `Rename ${lane.name}` : `Card limit for ${lane.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" type="submit" form="lane-dialog-form" busy={busy} busyLabel="Saving...">
            {mode === "rename" ? "Rename lane" : "Set limit"}
          </Button>
        </>
      }
    >
      <form id="lane-dialog-form" onSubmit={submit} noValidate>
        <TextField
          label={mode === "rename" ? "Lane name" : "Most cards in this lane"}
          hint={mode === "limit" ? "Going over turns the count indigo, a nudge to finish work before starting more." : undefined}
          value={value}
          inputMode={mode === "limit" ? "numeric" : undefined}
          maxLength={mode === "rename" ? 40 : 2}
          error={error}
          validate={check}
          onValueChange={(v) => {
            setValue(v);
            if (error && !check(v)) setError(undefined);
          }}
          data-autofocus
          autoComplete="off"
        />
      </form>
    </Modal>
  );
}
