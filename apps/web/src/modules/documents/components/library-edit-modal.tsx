"use client";

import { useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import type { LibraryCategory, LibraryDocument } from "@big-brain/types";
import { Alert, Button, Modal, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { changedFields, formFromDocument } from "../lib/library-form";
import { useLibraryForm } from "../lib/use-library-form";
import { useLinkOptions } from "../lib/use-link-options";
import { LibraryFields } from "./library-fields";

export interface LibraryEditModalProps {
  doc: LibraryDocument;
  categories: LibraryCategory[];
  onClose: () => void;
  onSaved: (doc: LibraryDocument) => void;
}

/** "Edit details": the same fields as Add document, sending only what changed. */
export function LibraryEditModal({ doc, categories, onClose, onSaved }: LibraryEditModalProps) {
  const { toast } = useToast();
  const links = useLinkOptions();
  const [original] = useState(() => formFromDocument(doc));
  const formApi = useLibraryForm(original);
  const [nothingChanged, setNothingChanged] = useState(false);
  const [save, { busy, error }] = useAction((fields: ReturnType<typeof changedFields>) => api.library.update(doc.id, fields));

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!formApi.validateAll()) return;
    const fields = changedFields(original, formApi.form);
    if (Object.keys(fields).length === 0) {
      setNothingChanged(true);
      return;
    }
    const saved = await save(fields);
    if (saved) {
      toast({ title: "Details saved", description: saved.title });
      onSaved(saved);
    }
  };

  // A retired category stays pickable on documents that already use it.
  const offered = categories.filter((c) => !c.retired || c.id === doc.category.id);

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={Pencil}
      title="Edit details"
      className="bb-cardsheet bb-docmodal w-full max-w-[46rem]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" icon={Pencil} type="submit" form="library-edit-form" busy={busy} busyLabel="Saving...">
            Save details
          </Button>
        </>
      }
    >
      <form id="library-edit-form" className="flex flex-col gap-4" onSubmit={submit} noValidate onChange={() => setNothingChanged(false)}>
        {links.loading ? (
          <Skeleton shape="block" height={220} />
        ) : (
          <LibraryFields api={formApi} categories={offered} projectOptions={links.projects} opportunityOptions={links.opportunities} />
        )}
        {nothingChanged ? (
          <Alert tone="info" title="Nothing has changed">
            Change a detail, then choose Save details.
          </Alert>
        ) : null}
        {error ? (
          <Alert tone="danger" title="Could not save the details" urgent>
            {error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
