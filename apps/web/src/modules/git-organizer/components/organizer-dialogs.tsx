"use client";

import { useState, type FormEvent } from "react";
import { FolderGit2, FolderInput, Pencil } from "lucide-react";
import type { GitProject, GitProjectInput, GitRepository } from "@big-brain/types";
import { Alert, Button, Modal, Select, TextArea, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { countWords } from "../lib/organizer";

const FORM_ID = "git-organizer-form";

function Footer({ busy, onClose, action }: { busy: boolean; onClose: () => void; action: string }) {
  return (
    <>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button variant="solid" type="submit" form={FORM_ID} busy={busy} busyLabel="Saving...">
        {action}
      </Button>
    </>
  );
}

/** Makes a git project, or edits one: its name, what it is, and the project here it belongs to. */
export function GitProjectDialog({ project, onClose, onSaved }: { project: GitProject | null; onClose: () => void; onSaved: (saved: GitProject) => void }) {
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [opsId, setOpsId] = useState(project?.opsProject?.id ?? "");
  const [nameError, setNameError] = useState<string>();
  const ops = useResource(() => api.projects.list(), []);
  const [save, saving] = useAction((input: GitProjectInput) => (project ? api.gitOrganizer.updateProject(project.id, input) : api.gitOrganizer.createProject(input)));

  const options = ops.status === "ready" ? ops.data.map((p) => ({ value: p.id, label: p.name })) : [];
  // The linked project stays a choice even when this person is not in it, or it is archived.
  const linked = project?.opsProject;
  if (linked && !options.some((o) => o.value === linked.id)) options.unshift({ value: linked.id, label: linked.name });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setNameError("Enter a name.");
    const saved = await save({ name: name.trim(), description: description.trim() || null, opsProjectId: opsId || null });
    if (!saved) return;
    onSaved(saved);
    onClose();
  };

  return (
    <Modal
      open
      onClose={saving.busy ? () => undefined : onClose}
      icon={FolderGit2}
      title={project ? "Edit git project" : "New git project"}
      footer={<Footer busy={saving.busy} onClose={onClose} action={project ? "Save changes" : "Create git project"} />}
    >
      <form id={FORM_ID} className="flex flex-col gap-4" onSubmit={(e) => void submit(e)} noValidate>
        <TextField
          label="Name"
          value={name}
          maxLength={80}
          required
          data-autofocus
          error={nameError}
          onChange={(e) => {
            setName(e.target.value);
            if (e.target.value.trim()) setNameError(undefined);
          }}
          onBlur={() => {
            // Only after they typed something: opening the dialog and moving on is not a mistake yet.
            if (name && !name.trim()) setNameError("Enter a name.");
          }}
        />
        <TextArea label="Description" value={description} maxLength={300} rows={2} onChange={(e) => setDescription(e.target.value)} optional />
        <Select
          label="Linked project"
          hint="Its repositories then show on that project's Overview, for people with access here."
          options={options}
          placeholder="No link"
          searchable
          value={opsId}
          onChange={(e) => setOpsId(e.target.value)}
          optional
        />
        {saving.error ? (
          <Alert tone="danger" title="Not saved">
            {saving.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}

const UNSORTED = "unsorted";

/** The way to move repositories without dragging: on phones, from the keyboard, or many at once. */
export function MoveDialog({ repositories, projects, onClose, onMove }: { repositories: GitRepository[]; projects: GitProject[]; onClose: () => void; onMove: (gitProjectId: string | null) => void }) {
  const one = repositories.length === 1 ? repositories[0] : undefined;
  const [to, setTo] = useState(one ? (one.gitProjectId ?? UNSORTED) : (projects[0]?.id ?? UNSORTED));
  return (
    <Modal
      open
      onClose={onClose}
      icon={FolderInput}
      title={`Move ${one ? one.name : countWords(repositories.length)}`}
      footer={<Footer busy={false} onClose={onClose} action="Move" />}
    >
      <form
        id={FORM_ID}
        onSubmit={(e) => {
          e.preventDefault();
          onMove(to === UNSORTED ? null : to);
          onClose();
        }}
      >
        <Select label="Move to" searchable value={to} onChange={(e) => setTo(e.target.value)} options={[...projects.map((p) => ({ value: p.id, label: p.name })), { value: UNSORTED, label: "Unsorted" }]} />
      </form>
    </Modal>
  );
}

/** A line only we see, such as "Replaced by scriptor-api-v2". GitHub's own description stays as it is. */
export function NoteDialog({ repository, onClose, onSave }: { repository: GitRepository; onClose: () => void; onSave: (note: string | null) => Promise<GitRepository> }) {
  const [note, setNote] = useState(repository.note ?? "");
  const [save, saving] = useAction(onSave);
  return (
    <Modal open onClose={onClose} icon={Pencil} title={`Note on ${repository.name}`} footer={<Footer busy={saving.busy} onClose={onClose} action="Save note" />}>
      <form
        id={FORM_ID}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save(note.trim() || null).then((saved) => saved && onClose());
        }}
      >
        <TextField label="Note" hint="Only shown here, not on GitHub." value={note} maxLength={200} data-autofocus onChange={(e) => setNote(e.target.value)} />
        {saving.error ? (
          <Alert tone="danger" title="Not saved">
            {saving.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
