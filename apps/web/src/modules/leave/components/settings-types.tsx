"use client";

import { useState } from "react";
import { CalendarCheck, Pencil, Plus, Undo2 } from "lucide-react";
import type { LeaveType } from "@big-brain/types";
import { leaveDaysLabel } from "@big-brain/shared";
import { Button, EmptyState, Note, StatusTag, Table, type TableColumn, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { errorText, LeaveError } from "./leave-parts";
import { TypeFormModal } from "./type-form-modal";

/** Settings, Leave types: add, edit days, retire (never delete). Retiring has an Undo. */
export function SettingsTypes() {
  const { toast } = useToast();
  const types = useResource(() => api.leave.listTypes(), []);
  const [target, setTarget] = useState<LeaveType | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const replace = (updated: LeaveType) => types.setData((rows) => rows.map((t) => (t.id === updated.id ? updated : t)));

  const setRetired = async (type: LeaveType, retired: boolean, withUndo: boolean) => {
    setBusyId(type.id);
    try {
      const updated = await api.leave.updateType(type.id, { retired });
      replace(updated);
      toast({
        tone: "info",
        icon: retired ? Undo2 : CalendarCheck,
        title: retired ? `${type.name} retired` : `${type.name} is back`,
        description: retired ? "People cannot ask for it any more. Old requests keep it." : undefined,
        onUndo: withUndo ? () => void setRetired(type, !retired, false) : undefined,
      });
    } catch (error) {
      toast({ tone: "danger", title: "That did not work", description: errorText(error) });
    } finally {
      setBusyId(null);
    }
  };

  const columns: TableColumn<LeaveType>[] = [
    { id: "name", header: "Type", sortValue: (t) => t.position, cell: (t) => <span className="text-text">{t.name}</span> },
    { id: "days", header: "Days a year", numeric: true, cell: (t) => (t.yearlyHalfDays === null ? "No limit" : leaveDaysLabel(t.yearlyHalfDays)) },
    { id: "counts", header: "Counts", cell: (t) => (t.counts === "working_days" ? "Working days" : "Calendar days") },
    { id: "who", header: "Who", cell: (t) => (t.needsEligibility ? "Turned on per person" : "Everyone") },
    {
      id: "status",
      header: "Status",
      cell: (t) => (t.retired ? <StatusTag tone="neutral" icon={Undo2}>Retired</StatusTag> : <StatusTag status="done">Active</StatusTag>),
    },
    {
      id: "actions",
      header: "Actions",
      hideHeader: true,
      cell: (t) => (
        <span className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="secondary" icon={Pencil} aria-label={`Edit ${t.name}`} onClick={() => setTarget(t)}>
            Edit
          </Button>
          <Button size="sm" variant="secondary" icon={t.retired ? CalendarCheck : Undo2} disabled={busyId === t.id} aria-label={`${t.retired ? "Bring back" : "Retire"} ${t.name}`} onClick={() => void setRetired(t, !t.retired, !t.retired)}>
            {t.retired ? "Bring back" : "Retire"}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <section aria-label="Leave types" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Note size="body">Days are per person per year. Retiring a type keeps old requests; nothing is deleted.</Note>
        {/* Standard has this button in the table card's head. */}
        <Button icon={Plus} variant="secondary" className="standard:hidden" onClick={() => setTarget("new")}>
          Add type
        </Button>
      </div>
      <Table
        caption="Leave types"
        title="Leave types"
        titleMeta={types.status === "ready" ? `${types.data.length} ${types.data.length === 1 ? "type" : "types"}` : undefined}
        titleActions={
          <Button size="sm" icon={Plus} variant="secondary" onClick={() => setTarget("new")}>
            Add type
          </Button>
        }
        columns={columns}
        rows={types.status === "ready" ? types.data : []}
        getRowId={(t) => t.id}
        status={types.status === "loading" ? "loading" : types.status === "error" ? "error" : "ready"}
        error={types.status === "error" ? <LeaveError title="Could not load leave types" message={types.error.message} onRetry={types.reload} /> : undefined}
        empty={
          <EmptyState icon={CalendarCheck} title="No leave types" action={<Button icon={Plus} onClick={() => setTarget("new")}>Add type</Button>}>
            Add the first type, such as Casual leave.
          </EmptyState>
        }
      />
      <TypeFormModal
        target={target}
        onClose={() => setTarget(null)}
        onSaved={(saved, created) => {
          setTarget(null);
          if (created) types.setData((rows) => [...rows, saved]);
          else replace(saved);
          toast({ tone: "success", icon: CalendarCheck, title: created ? `${saved.name} added` : `${saved.name} saved` });
        }}
      />
    </section>
  );
}
