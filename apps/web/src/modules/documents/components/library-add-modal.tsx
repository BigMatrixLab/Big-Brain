"use client";

import { useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import type { LibraryCategory, LibraryDocument } from "@big-brain/types";
import { Alert, Button, FileDrop, Modal, Skeleton, useToast, type FileDropItem, type FileRejection } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { LIBRARY_ACCEPT, MAX_LIBRARY_FILE_BYTES, titleFromFileName } from "../lib/library";
import { EMPTY_LIBRARY_FORM, toFields } from "../lib/library-form";
import { shrinkImage } from "../lib/library-image";
import { useLibraryForm } from "../lib/use-library-form";
import { useLinkOptions } from "../lib/use-link-options";
import { LibraryFields } from "./library-fields";

export interface LibraryAddModalProps {
  categories: LibraryCategory[];
  onClose: () => void;
  onAdded: (doc: LibraryDocument) => void;
}

/** "Add document": the file, its details, and one Solid button. JPG and PNG over 1 MB are shrunk in the browser first. */
export function LibraryAddModal({ categories, onClose, onAdded }: LibraryAddModalProps) {
  const { toast } = useToast();
  const links = useLinkOptions();
  const formApi = useLibraryForm(EMPTY_LIBRARY_FORM);
  const { form, set, validateAll } = formApi;
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [preparing, setPreparing] = useState(false);
  /** The title we filled in from the file name; it is replaced by a new file only while the person has not edited it. */
  const autoTitle = useRef("");

  const [create, { busy, error }] = useAction((chosen: File) =>
    api.library.create({ ...toFields(form), file: chosen, fileName: chosen.name, versionNote: form.versionNote.trim() || null }),
  );

  const onFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    setFileError(undefined);
    setPreparing(true);
    const ready = await shrinkImage(picked);
    setPreparing(false);
    setFile(ready);
    const suggested = titleFromFileName(picked.name);
    if (form.title.trim() === "" || form.title === autoTitle.current) {
      set("title", suggested);
      autoTitle.current = suggested;
    }
  };

  const onReject = (rejections: FileRejection[]) => {
    setFile(null);
    setFileError(rejections[0]?.message);
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const valid = validateAll();
    if (!file) setFileError("Choose the file to add. PDF, JPG, PNG, Word or Excel, up to 25 MB.");
    if (!valid || !file) return;
    const doc = await create(file);
    if (doc) {
      toast({ title: "Document added", description: doc.title });
      onAdded(doc);
    }
  };

  const rows: FileDropItem[] = file
    ? [{ id: "library-file", name: file.name, size: file.size, type: file.type, status: preparing ? "uploading" : "ready", file }]
    : preparing
      ? [{ id: "library-file", name: "Preparing the image", size: 0, status: "uploading" }]
      : [];

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={Plus}
      title="Add document"
      className="bb-cardsheet bb-docmodal w-full max-w-[46rem]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" icon={Plus} type="submit" form="library-add-form" busy={busy} busyLabel="Adding..." disabled={preparing}>
            Add document
          </Button>
        </>
      }
    >
      <form id="library-add-form" className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <FileDrop
          title="Drop the file here"
          accept={LIBRARY_ACCEPT}
          acceptLabel="PDF, JPG, PNG, Word or Excel"
          maxSize={MAX_LIBRARY_FILE_BYTES}
          browseLabel="Choose a file"
          files={rows}
          error={fileError}
          onFiles={(files) => void onFiles(files)}
          onReject={onReject}
          onRemove={() => {
            setFile(null);
          }}
        />
        {links.loading ? (
          <Skeleton shape="block" height={160} />
        ) : (
          <LibraryFields api={formApi} categories={categories.filter((c) => !c.retired)} projectOptions={links.projects} opportunityOptions={links.opportunities} withVersionNote />
        )}
        {error ? (
          <Alert tone="danger" title="Could not add the document" urgent>
            {error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
