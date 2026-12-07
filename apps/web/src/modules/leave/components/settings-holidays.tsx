"use client";

import { useState } from "react";
import { CalendarCheck, Pencil, Plus, Trash2 } from "lucide-react";
import type { Holiday } from "@big-brain/types";
import { dhakaDayKey, formatDayKey } from "@big-brain/shared";
import { Button, EmptyState, Select, Table, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { errorText, LeaveError } from "./leave-parts";
import { HolidayFormModal } from "./holiday-form-modal";

const scopeLabel = (h: Holiday) => (h.entityId === null ? "Company and Lab" : h.entityId === "lab" ? "Lab only" : "Company only");

/** Settings, Holidays: company holidays per year. Add, edit, remove (Undo brings it back). */
export function SettingsHolidays() {
  const { toast } = useToast();
  const thisYear = Number(dhakaDayKey(Date.now()).slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const holidays = useResource(() => api.leave.listHolidays(year), [year]);
  const [target, setTarget] = useState<Holiday | "new" | null>(null);
  const sort = (rows: Holiday[]) => [...rows].sort((a, b) => a.day.localeCompare(b.day));

  const remove = async (h: Holiday) => {
    try {
      await api.leave.deleteHoliday(h.id);
      holidays.setData((rows) => rows.filter((r) => r.id !== h.id));
      toast({
        tone: "info",
        icon: Trash2,
        title: `${h.name} removed`,
        description: formatDayKey(h.day),
        onUndo: () => {
          void api.leave.createHoliday({ day: h.day, name: h.name, entityId: h.entityId }).then(
            (back) => holidays.setData((rows) => (back.day.startsWith(String(year)) ? sort([...rows, back]) : rows)),
            (error: unknown) => toast({ tone: "danger", title: "Could not bring it back", description: errorText(error) }),
          );
        },
      });
    } catch (error) {
      toast({ tone: "danger", title: "Not removed", description: errorText(error) });
    }
  };

  const columns: TableColumn<Holiday>[] = [
    { id: "day", header: "Date", sortValue: (h) => h.day, cell: (h) => <span className="whitespace-nowrap">{formatDayKey(h.day)}</span> },
    { id: "name", header: "Holiday", sortValue: (h) => h.name.toLowerCase(), cell: (h) => <span className="text-text">{h.name}</span> },
    { id: "scope", header: "Applies to", cell: (h) => scopeLabel(h) },
    {
      id: "actions",
      header: "Actions",
      hideHeader: true,
      cell: (h) => (
        <span className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="secondary" icon={Pencil} aria-label={`Edit ${h.name}`} onClick={() => setTarget(h)}>
            Edit
          </Button>
          <Button size="sm" variant="secondary" icon={Trash2} aria-label={`Remove ${h.name}`} onClick={() => void remove(h)}>
            Remove
          </Button>
        </span>
      ),
    },
  ];

  return (
    <section aria-label="Holidays" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Select
          label="Year"
          value={String(year)}
          onChange={(event) => setYear(Number(event.target.value))}
          options={[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => ({ value: String(y), label: String(y) }))}
          className="w-40"
        />
        {/* Standard has this button in the table card's head. */}
        <Button icon={Plus} variant="secondary" className="standard:hidden" onClick={() => setTarget("new")}>
          Add holiday
        </Button>
      </div>
      <Table
        caption={`Company holidays ${year}`}
        title={`Company holidays ${year}`}
        titleMeta={holidays.status === "ready" ? `${holidays.data.length} ${holidays.data.length === 1 ? "holiday" : "holidays"}` : undefined}
        titleActions={
          <Button size="sm" icon={Plus} variant="secondary" onClick={() => setTarget("new")}>
            Add holiday
          </Button>
        }
        columns={columns}
        rows={holidays.status === "ready" ? holidays.data : []}
        meta={holidays.status === "ready" ? `${holidays.data.length} in ${year}` : undefined}
        getRowId={(h) => h.id}
        defaultSort={{ columnId: "day", direction: "ascending" }}
        status={holidays.status === "loading" ? "loading" : holidays.status === "error" ? "error" : "ready"}
        error={holidays.status === "error" ? <LeaveError title="Could not load holidays" message={holidays.error.message} onRetry={holidays.reload} /> : undefined}
        empty={
          <EmptyState icon={CalendarCheck} title={`No holidays for ${year}`} action={<Button icon={Plus} onClick={() => setTarget("new")}>Add holiday</Button>}>
            Leave uses up days on every working day until you add the company holidays.
          </EmptyState>
        }
      />
      <HolidayFormModal
        target={target}
        year={year}
        onClose={() => setTarget(null)}
        onSaved={(saved, created) => {
          setTarget(null);
          const inYear = saved.day.startsWith(String(year));
          holidays.setData((rows) => sort(created ? (inYear ? [...rows, saved] : rows) : inYear ? rows.map((r) => (r.id === saved.id ? saved : r)) : rows.filter((r) => r.id !== saved.id)));
          toast({ tone: "success", icon: CalendarCheck, title: created ? `${saved.name} added` : `${saved.name} saved`, description: formatDayKey(saved.day) });
        }}
      />
    </section>
  );
}
