"use client";

import { useEffect, useState } from "react";
import { CalendarCheck, Plus } from "lucide-react";
import type { LeaveBalance, LeavePersonSettings } from "@big-brain/types";
import { dhakaDayKey, formatDateTime, leaveDaysLabel } from "@big-brain/shared";
import { Alert, Button, EmptyState, LoadingRegion, Panel, Select, Skeleton, Switch, Table, TextArea, TextField, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { parseDaysToHalfDays, signedDaysLabel } from "../lib/leave-view";
import { errorText, LeaveError } from "./leave-parts";

const days = (half: number | null) => (half === null ? "No limit" : leaveDaysLabel(half));

const COLUMNS: TableColumn<LeaveBalance>[] = [
  { id: "type", header: "Type", cell: (b) => <span className="text-text">{b.type.name}</span> },
  { id: "yearly", header: "Yearly", numeric: true, cell: (b) => days(b.yearlyHalfDays) },
  { id: "adjust", header: "Adjusted", numeric: true, cell: (b) => (b.adjustmentHalfDays === 0 ? "0 days" : signedDaysLabel(b.adjustmentHalfDays)) },
  { id: "used", header: "Used", numeric: true, cell: (b) => leaveDaysLabel(b.usedHalfDays) },
  { id: "pending", header: "Pending", numeric: true, cell: (b) => leaveDaysLabel(b.pendingHalfDays) },
  { id: "left", header: "Left", numeric: true, cell: (b) => days(b.leftHalfDays) },
];

function AdjustForm({ settings, onSaved }: { settings: LeavePersonSettings; onSaved: (next: LeavePersonSettings) => void }) {
  const { toast } = useToast();
  const [typeId, setTypeId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"typeId" | "amount" | "note", string>>>({});
  const check = (): typeof errors => ({
    ...(typeId ? {} : { typeId: "Choose a leave type." }),
    ...(parseDaysToHalfDays(amount) === null ? { amount: "Enter whole or half days, like 2 to add or -1.5 to take away." } : {}),
    ...(note.trim().length < 3 ? { note: "Say why in a few words, at least 3 characters." } : note.trim().length > 300 ? { note: "Shorten the note to 300 characters." } : {}),
  });
  const [save, state] = useAction((halfDays: number) => api.leave.adjust({ userId: settings.person.id, typeId, year: settings.year, halfDays, note: note.trim() }));

  useEffect(() => {
    setTypeId("");
    setAmount("");
    setNote("");
    setErrors({});
    state.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.person.id, settings.year]);

  const submit = async () => {
    const found = check();
    setErrors(found);
    const half = parseDaysToHalfDays(amount);
    if (Object.keys(found).length > 0 || half === null) return;
    const next = await save(half);
    if (!next) return;
    onSaved(next);
    setAmount("");
    setNote("");
    toast({ tone: "success", icon: CalendarCheck, title: "Balance adjusted", description: `${settings.person.name}, ${signedDaysLabel(half)}` });
  };

  return (
    <form className="flex flex-col gap-4" noValidate aria-label="Adjust a balance" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Leave type"
          placeholder="Choose a type"
          value={typeId}
          onChange={(event) => { setTypeId(event.target.value); setErrors((c) => ({ ...c, typeId: undefined })); }}
          onBlur={() => setErrors((c) => ({ ...c, typeId: check().typeId }))}
          error={errors.typeId}
          options={settings.balances.map((b) => ({ value: b.type.id, label: b.type.name }))}
        />
        <TextField
          label="Days to add or take away"
          hint={`For ${settings.year}. Use a minus sign to take days away.`}
          inputMode="decimal"
          value={amount}
          onValueChange={(v) => { setAmount(v); if (errors.amount) setErrors((c) => ({ ...c, amount: parseDaysToHalfDays(v) === null ? c.amount : undefined })); }}
          onBlur={() => setErrors((c) => ({ ...c, amount: check().amount }))}
          error={errors.amount}
          placeholder="2 or -1.5"
        />
      </div>
      <TextArea label="Note" hint="Everyone with access to the audit log can read it." value={note} onValueChange={(v) => { setNote(v); if (errors.note) setErrors((c) => ({ ...c, note: undefined })); }} onBlur={() => setErrors((c) => ({ ...c, note: check().note }))} error={errors.note} limit={300} maxRows={4} />
      {state.error ? (
        <Alert tone="danger" title="Not adjusted">
          {state.error.message}
        </Alert>
      ) : null}
      <div>
        <Button variant="secondary" icon={Plus} type="submit" busy={state.busy} busyLabel="Saving...">
          Save adjustment
        </Button>
      </div>
    </form>
  );
}

/** Settings, People: one person's balances, who may use gated types, and adjustments with a required note. */
export function SettingsPeople() {
  const { toast } = useToast();
  const year = Number(dhakaDayKey(Date.now()).slice(0, 4));
  const people = useResource(() => api.people.list().then((all) => all.filter((p) => p.status === "active")), []);
  const [personId, setPersonId] = useState("");
  const chosen = personId || (people.status === "ready" ? (people.data[0]?.id ?? "") : "");
  const settings = useResource(() => (chosen ? api.leave.person(chosen, year) : Promise.resolve(null)), [chosen, year]);
  const [busyType, setBusyType] = useState<string | null>(null);

  const setEligible = async (typeId: string, eligible: boolean) => {
    setBusyType(typeId);
    try {
      settings.setData(await api.leave.setEligibility({ userId: chosen, typeId, eligible }));
    } catch (error) {
      toast({ tone: "danger", title: "That did not work", description: errorText(error) });
    } finally {
      setBusyType(null);
    }
  };

  if (people.status === "error") return <LeaveError title="Could not load people" message={people.error.message} onRetry={people.reload} />;

  return (
    <section aria-label="People" className="flex flex-col gap-4">
      <Select
        label="Person"
        value={chosen}
        onChange={(event) => setPersonId(event.target.value)}
        options={people.status === "ready" ? people.data.map((p) => ({ value: p.id, label: p.name })) : []}
        disabled={people.status !== "ready"}
        className="max-w-sm"
      />
      {settings.status === "loading" || people.status === "loading" ? (
        <LoadingRegion label="Loading balances" className="flex flex-col gap-3">
          <Skeleton shape="block" height={200} />
        </LoadingRegion>
      ) : settings.status === "error" ? (
        <LeaveError title="Could not load balances" message={settings.error.message} onRetry={settings.reload} />
      ) : settings.data ? (
        <>
          <Table
            caption={`Leave balances for ${settings.data.person.name}, ${settings.data.year}`}
            title={`Leave balances for ${settings.data.person.name}`}
            titleMeta={`Leave year ${settings.data.year}`}
            columns={COLUMNS}
            rows={settings.data.balances}
            getRowId={(b) => b.type.id}
            meta={`Leave year ${settings.data.year}`}
          />
          {settings.data.balances.some((b) => b.type.needsEligibility) ? (
            <Panel title="Who may use gated types" headingLevel={2}>
              <div className="flex flex-col gap-3">
                {settings.data.balances
                  .filter((b) => b.type.needsEligibility)
                  .map((b) => (
                    <Switch
                      key={b.type.id}
                      label={`${b.type.name} leave is on for ${settings.data!.person.name}`}
                      checked={settings.data!.eligibleTypeIds.includes(b.type.id)}
                      disabled={busyType === b.type.id}
                      onCheckedChange={(on) => void setEligible(b.type.id, on)}
                    />
                  ))}
              </div>
            </Panel>
          ) : null}
          <Panel title="Adjust a balance" headingLevel={2}>
            <AdjustForm settings={settings.data} onSaved={settings.setData} />
          </Panel>
          <Panel title="Adjustments" headingLevel={2} meta={`${settings.data.adjustments.length}`}>
            {settings.data.adjustments.length === 0 ? (
              <EmptyState icon={CalendarCheck} title="No adjustments">
                Adjustments you save show here with the note and who made them.
              </EmptyState>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {settings.data.adjustments.map((a) => (
                  <li key={a.id} className="flex flex-col">
                    <span className="text-text">
                      {a.type.name}, {a.year}: {signedDaysLabel(a.halfDays)}
                    </span>
                    <span className="text-text">{a.note}</span>
                    <span className="bb-muted type-meta">
                      {a.by.name}, {formatDateTime(a.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      ) : null}
    </section>
  );
}
