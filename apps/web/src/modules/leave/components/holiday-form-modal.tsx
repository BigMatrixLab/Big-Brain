"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import type { EntityId, Holiday } from "@big-brain/types";
import { Alert, Button, DateField, Modal, Note, Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";

interface Draft {
  day: string;
  name: string;
  scope: "both" | EntityId;
}
type Errors = Partial<Record<"day" | "name", string>>;

function validate(d: Draft): Errors {
  const errors: Errors = {};
  if (!d.day) errors.day = "Enter the date of the holiday.";
  if (d.name.trim().length < 2) errors.name = "Enter a name of at least 2 characters.";
  return errors;
}

export interface HolidayFormModalProps {
  /** A holiday to edit, "new" to add one, or null when closed. */
  target: Holiday | "new" | null;
  /** The year being listed, so a new holiday starts inside it. */
  year: number;
  onClose: () => void;
  onSaved: (holiday: Holiday, created: boolean) => void;
}

/** Add or edit a company holiday: date, name and who it applies to (both, Company or Lab). */
export function HolidayFormModal({ target, year, onClose, onSaved }: HolidayFormModalProps) {
  const creating = target === "new";
  const [draft, setDraft] = useState<Draft>({ day: "", name: "", scope: "both" });
  const [errors, setErrors] = useState<Errors>({});
  const [save, state] = useAction(async (d: Draft) => {
    const input = { day: d.day, name: d.name.trim(), entityId: d.scope === "both" ? null : d.scope };
    if (target === "new") return api.leave.createHoliday(input);
    if (target) return api.leave.updateHoliday(target.id, input);
    throw new Error("unreachable");
  });

  useEffect(() => {
    if (!target) return;
    setDraft(target === "new" ? { day: `${year}-01-01`, name: "", scope: "both" } : { day: target.day, name: target.name, scope: target.entityId ?? "both" });
    setErrors({});
    state.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    const fresh = validate(next);
    setErrors((current) => ({ day: current.day ? fresh.day : undefined, name: current.name ? fresh.name : undefined }));
  };

  const submit = async () => {
    const all = validate(draft);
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
      title={creating ? "Add holiday" : "Edit holiday"}
      className="bb-cardsheet w-[480px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={creating ? Plus : Pencil} onClick={submit} busy={state.busy} busyLabel="Saving...">
            {creating ? "Add holiday" : "Save holiday"}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <Note size="body">Leave does not use days up on a holiday.</Note>
        <DateField label="Date" value={draft.day} onValueChange={(day) => update({ day })} onBlur={() => setErrors((c) => ({ ...c, day: validate(draft).day }))} error={errors.day} />
        <TextField label="Name" value={draft.name} onValueChange={(name) => update({ name })} onBlur={() => setErrors((c) => ({ ...c, name: validate(draft).name }))} error={errors.name} placeholder="Victory Day" maxLength={80} data-autofocus />
        <Select
          label="Applies to"
          value={draft.scope}
          onChange={(event) => update({ scope: event.target.value as Draft["scope"] })}
          options={[
            { value: "both", label: "Company and Lab" },
            { value: "solutions", label: "Company only" },
            { value: "lab", label: "Lab only" },
          ]}
        />
        {state.error ? (
          <Alert tone="danger" title="Not saved">
            {state.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
