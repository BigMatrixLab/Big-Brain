"use client";

import { useState } from "react";
import { FolderPlus, Pencil, Trash2 } from "lucide-react";
import type { ChatCategory } from "@big-brain/types";
import { Alert, Button, Modal, TextField } from "@big-brain/ui";
import { useAction } from "@/shared/data/use-resource";

/** Name a new category, or rename a custom one. */
export function CategoryNameDialog({ category, onClose, onSave }: { category?: ChatCategory; onClose: () => void; onSave: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState(category?.name ?? "");
  const [touched, setTouched] = useState(false);
  const [save, { busy, error }] = useAction(async (value: string) => {
    await onSave(value);
    return true as const;
  });
  const problem = name.trim() ? undefined : "Name the category.";
  const submit = async () => {
    if (problem) return setTouched(true);
    if (await save(name.trim())) onClose();
  };
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={category ? Pencil : FolderPlus}
      title={category ? "Rename category" : "New category"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" busy={busy} busyLabel="Saving..." onClick={() => void submit()}>
            {category ? "Rename" : "Create category"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="Category name"
          value={name}
          onValueChange={setName}
          maxLength={40}
          placeholder="Events"
          hint={category ? undefined : "It goes below the other text categories. Drag channels into it, or use a channel's menu."}
          error={touched ? problem : undefined}
          data-autofocus
        />
        {error ? (
          <Alert tone="danger" title="Could not save the category">
            {error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}

/** Confirm deleting a custom category. No channel is deleted. */
export function DeleteCategoryDialog({ category, onClose, onDelete }: { category: ChatCategory; onClose: () => void; onDelete: () => Promise<unknown> }) {
  const [run, { busy, error }] = useAction(async () => {
    await onDelete();
    return true as const;
  });
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      role="alertdialog"
      icon={Trash2}
      title={`Delete the category "${category.name}"?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Keep category
          </Button>
          <Button variant="danger" icon={Trash2} busy={busy} busyLabel="Deleting..." onClick={() => void run().then((ok) => ok && onClose())}>
            Delete category
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0">No channel is deleted. Its channels go back to their own categories: a project&apos;s channels to the project, the others to Company, Lab or Channels.</p>
        {error ? (
          <Alert tone="danger" title="Could not delete the category">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
