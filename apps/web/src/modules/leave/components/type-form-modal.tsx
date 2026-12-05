"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import type { LeaveCountMode, LeaveType } from "@big-brain/types";
import { Alert, Button, Modal, Select, Switch, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";

interface Draft {
  name: string;
  code: string;
  days: string;
  counts: LeaveCountMode;
  needsEligibility: boolean;
  noteOver: string;
}
type Errors = Partial<Record<"name" | "code" | "days" | "noteOver", string>>;

const EMPTY: Draft = { name: "", code: "", days: "", counts: "working_days", needsEligibility: false, noteOver: "" };

function toDraft(t: LeaveType): Draft {
  return {
    name: t.name,
    code: t.code,
    days: t.yearlyHalfDays === null ? "" : String(t.yearlyHalfDays / 2),
    counts: t.counts,
    needsEligibility: t.needsEligibility,
    noteOver: t.requiresNoteOverDays === null ? "" : String(t.requiresNoteOverDays),
  };
}

/** Half days from "10" or "7.5"; null for empty (no limit); NaN when it is not a whole or half day. */
function halfDaysOf(text: string): number | null {
  if (!text.trim()) return null;
  const half = Number(text) * 2;
  return Number.isInteger(half) && half > 0 ? half : Number.NaN;
}

export function validateType(d: Draft, creating: boolean): Errors {
  const errors: Errors = {};
  if (d.name.trim().length < 2) errors.name = "Enter a name of at least 2 characters.";
  if (creating && !/^[a-z][a-z0-9_]{1,23}$/.test(d.code)) errors.code = "Use 2 to 24 lowercase letters, digits or underscores, starting with a letter.";
  if (Number.isNaN(halfDaysOf(d.days))) errors.days = "Enter whole or half days, like 10 or 7.5, or leave it empty for no limit.";
  if (d.noteOver.trim() && !/^\d+$/.test(d.noteOver.trim())) errors.noteOver = "Enter a whole number of days, or leave it empty.";
  return errors;
}

export interface TypeFormModalProps {
  /** A type to edit, "new" to add one, or null when closed. */
  target: LeaveType | "new" | null;
  onClose: () => void;
  onSaved: (type: LeaveType, created: boolean) => void;
}

/** Add or edit a leave type: name, days a year (empty for no limit), how days count, who may use it. Retire from the list. */
export function TypeFormModal({ target, onClose, onSaved }: TypeFormModalProps) {
  const creating = target === "new";
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [save, state] = useAction(async (d: Draft) => {
    const input = {
      name: d.name.trim(),
      yearlyHalfDays: halfDaysOf(d.days),
      counts: d.counts,
      needsEligibility: d.needsEligibility,
      requiresNoteOverDays: d.noteOver.trim() ? Number(d.noteOver) : null,
    };
    if (target === "new") return api.leave.createType({ ...input, code: d.code });
    if (target) return api.leave.updateType(target.id, input);
    throw new Error("unreachable");
  });

  useEffect(() => {
    if (!target) return;
    setDraft(target === "new" ? EMPTY : toDraft(target));
    setErrors({});
    state.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    const fresh = validateType(next, creating);
    setErrors((current) => Object.fromEntries(Object.keys(current).filter((k) => fresh[k as keyof Errors]).map((k) => [k, fresh[k as keyof Errors]])));
  };
  const blur = (field: keyof Errors) => setErrors((current) => ({ ...current, [field]: validateType(draft, creating)[field] }));

  const submit = async () => {
    const all = validateType(draft, creating);
    setErrors(all);
    if (Object.keys(all).length > 0) return;
    const done = await save(draft);
    if (done) onSaved(done, creating);
  };

  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      icon={creating ? Plus : Pencil}
      title={creating ? "Add leave type" : `Edit ${target && typeof target === "object" ? target.name : "leave type"}`}
      className="bb-cardsheet w-[520px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={creating ? Plus : Pencil} onClick={submit} busy={state.busy} busyLabel="Saving...">
            {creating ? "Add type" : "Save type"}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <TextField label="Name" value={draft.name} onValueChange={(name) => update({ name })} onBlur={() => blur("name")} error={errors.name} maxLength={40} data-autofocus />
        {creating ? (
          <TextField label="Code" hint="Short and fixed, like study. It cannot change later." value={draft.code} onValueChange={(code) => update({ code: code.toLowerCase() })} onBlur={() => blur("code")} error={errors.code} maxLength={24} />
        ) : null}
        <TextField label="Days a year" hint="Leave it empty for no limit." inputMode="decimal" value={draft.days} onValueChange={(days) => update({ days })} onBlur={() => blur("days")} error={errors.days} />
        <Select
          label="How days count"
          value={draft.counts}
          onChange={(event) => update({ counts: event.target.value as LeaveCountMode })}
          options={[
            { value: "working_days", label: "Working days (skips weekends and holidays)" },
            { value: "calendar_days", label: "Calendar days (every day counts)" },
          ]}
        />
        <TextField label="Medical note expected over" optional hint="Days. Shown as a reminder, not enforced." inputMode="numeric" value={draft.noteOver} onValueChange={(noteOver) => update({ noteOver })} onBlur={() => blur("noteOver")} error={errors.noteOver} />
        <Switch label="Only for people a Superadmin turns it on for" checked={draft.needsEligibility} onCheckedChange={(needsEligibility) => update({ needsEligibility })} />
        {state.error ? (
          <Alert tone="danger" title="Not saved">
            {state.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
