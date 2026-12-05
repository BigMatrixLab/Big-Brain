"use client";

import { useState, type FormEvent } from "react";
import { Upload } from "lucide-react";
import type { LibraryDocument } from "@big-brain/types";
import { Alert, Button, FileDrop, Modal, TextField, useToast, type FileDropItem, type FileRejection } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { LIBRARY_ACCEPT, MAX_LIBRARY_FILE_BYTES } from "../lib/library";
import { shrinkImage } from "../lib/library-image";

export interface LibraryVersionModalProps {
  doc: Pick<LibraryDocument, "id" | "title" | "versionCount">;
  onClose: () => void;
  onAdded: (doc: LibraryDocument) => void;
}

/** "Upload new version": a file and a note. The old versions stay in the list. */
export function LibraryVersionModal({ doc, onClose, onAdded }: LibraryVersionModalProps) {
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [preparing, setPreparing] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | undefined>();
  const [add, { busy, error }] = useAction((chosen: File) => api.library.addVersion(doc.id, { file: chosen, fileName: chosen.name, note: note.trim() || null }));

  const checkNote = (value: string) => (value.trim().length > 500 ? "Keep the note under 500 characters." : undefined);

  const onFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    setFileError(undefined);
    setPreparing(true);
    setFile(await shrinkImage(picked));
    setPreparing(false);
  };

  const onReject = (rejections: FileRejection[]) => {
    setFile(null);
    setFileError(rejections[0]?.message);
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const problem = checkNote(note);
    setNoteError(problem);
    if (!file) setFileError("Choose the new file. PDF, JPG, PNG, Word or Excel, up to 25 MB.");
    if (problem || !file) return;
    const updated = await add(file);
    if (updated) {
      toast({ title: `Version ${updated.versionCount} uploaded`, description: updated.title });
      onAdded(updated);
    }
  };

  const rows: FileDropItem[] = file
    ? [{ id: "library-version-file", name: file.name, size: file.size, type: file.type, status: preparing ? "uploading" : "ready", file }]
    : [];

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={Upload}
      title="Upload new version"
      className="bb-cardsheet bb-docmodal"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" icon={Upload} type="submit" form="library-version-form" busy={busy} busyLabel="Uploading..." disabled={preparing}>
            Upload version
          </Button>
        </>
      }
    >
      <form id="library-version-form" className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <p className="m-0">
          This becomes version {doc.versionCount + 1} of {doc.title}. Earlier versions stay in the list.
        </p>
        <FileDrop
          title="Drop the new file here"
          accept={LIBRARY_ACCEPT}
          acceptLabel="PDF, JPG, PNG, Word or Excel"
          maxSize={MAX_LIBRARY_FILE_BYTES}
          browseLabel="Choose a file"
          files={rows}
          error={fileError}
          onFiles={(files) => void onFiles(files)}
          onReject={onReject}
          onRemove={() => setFile(null)}
        />
        <TextField
          label="Note"
          optional
          hint="What changed, such as Signed copy from Acme."
          value={note}
          error={noteError}
          onValueChange={(value) => {
            setNote(value);
            if (noteError) setNoteError(checkNote(value));
          }}
          onBlur={() => setNoteError(checkNote(note))}
        />
        {error ? (
          <Alert tone="danger" title="Could not upload the version" urgent>
            {error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
