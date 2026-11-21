"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import type { FundCategorySummary } from "@big-brain/types";
import { Alert, Button, Modal, MoneyField, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";

export interface CategoryModalProps {
  open: boolean;
  fundId: string;
  /** Edit this category instead of adding one. */
  editing: FundCategorySummary | null;
  onClose: () => void;
  onSaved: (name: string, mode: "added" | "saved") => void;
}

const NAME_ERROR = "Name the category, like Equipment.";

/** Add or edit a fund category with an optional limit. */
export function CategoryModal({ open, fundId, editing, onClose, onSaved }: CategoryModalProps) {
  const [name, setName] = useState("");
  const [allocated, setAllocated] = useState<number | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();
  const [save, saveState] = useAction((input: { name: string; allocatedPoisha: number | null }) =>
    editing ? api.finance.updateCategory(fundId, editing.id, input) : api.finance.addCategory(fundId, input),
  );

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setAllocated(editing?.allocatedPoisha ?? null);
    setNameError(undefined);
    saveState.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const submit = async () => {
    if (!name.trim()) {
      setNameError(NAME_ERROR);
      return;
    }
    const saved = await save({ name: name.trim(), allocatedPoisha: allocated });
    if (saved) onSaved(name.trim(), editing ? "saved" : "added");
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={editing ? Pencil : Plus}
      title={editing ? "Edit category" : "Add category"}
      className="w-[480px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" onClick={submit} busy={saveState.busy} busyLabel="Saving...">
            {editing ? "Save category" : "Add category"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="Category name"
          value={name}
          onValueChange={(v) => {
            setName(v);
            if (v.trim()) setNameError(undefined);
          }}
          onBlur={() => setNameError(name.trim() ? undefined : NAME_ERROR)}
          error={nameError}
          placeholder="Data collection"
          data-autofocus
        />
        <MoneyField label="Limit" optional value={allocated} onValueChange={setAllocated} hint="Set it when the funder caps this category. Spending over it shows a warning." />
        {saveState.error ? (
          <Alert tone="danger" title="Could not save the category">
            {saveState.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
