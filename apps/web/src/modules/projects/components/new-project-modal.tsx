"use client";

import { useMemo, useState, type FormEvent } from "react";
import { FolderKanban, Plus, UserPlus } from "lucide-react";
import type { Person, Project } from "@big-brain/types";
import { Alert, Avatar, Button, Chip, Menu, Modal, Select, Skeleton, TextArea, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "@/shell/entity-filter";
import { ENTITY_OPTIONS, entityIdsFor, type EntityChoice } from "../lib/project";

export interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (project: Project) => void;
}

const nameError = (value: string) => (value.trim() ? undefined : "Type a name for the project, such as Scriptor.");

/** Admin and Superadmin: name, entity, description, Lead and members. The creator becomes the Overseer. */
export function NewProjectModal({ open, onClose, onCreated }: NewProjectModalProps) {
  return open ? <NewProjectForm onClose={onClose} onCreated={onCreated} /> : null;
}

function NewProjectForm({ onClose, onCreated }: Omit<NewProjectModalProps, "open">) {
  const { viewer } = useViewer();
  const { entity } = useEntityFilter();
  const peopleRes = useResource(() => api.people.list(), []);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [choice, setChoice] = useState<EntityChoice>(
    entity !== "all" ? entity : viewer.entityIds.length === 2 ? "both" : (viewer.entityIds[0] ?? "solutions"),
  );
  const [leadId, setLeadId] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<{ name?: string; lead?: string }>({});
  const [create, { busy, error }] = useAction((input: Parameters<typeof api.projects.create>[0]) => api.projects.create(input));

  const active = useMemo<Person[]>(
    () => (peopleRes.status === "ready" ? peopleRes.data.filter((p) => p.status === "active").sort((a, b) => a.name.localeCompare(b.name)) : []),
    [peopleRes],
  );
  const byId = (id: string) => active.find((p) => p.id === id);
  const viewerIsLead = leadId === viewer.id;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = {
      name: nameError(name),
      lead: leadId ? undefined : "Choose who leads the project.",
    };
    setErrors(next);
    if (next.name || next.lead) return;
    const project = await create({
      name: name.trim(),
      description: description.trim(),
      entityIds: entityIdsFor(choice),
      leadId,
      memberIds: memberIds.filter((id) => id !== leadId),
    });
    if (project) onCreated(project);
  };

  const candidates = active.filter((p) => p.id !== leadId);

  return (
    <Modal
      open
      onClose={onClose}
      title="New project"
      icon={FolderKanban}
      className="w-full max-w-[560px]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Plus} type="submit" form="new-project-form" busy={busy} busyLabel="Creating...">
            Create project
          </Button>
        </>
      }
    >
      <form id="new-project-form" className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {error ? (
          <Alert tone="danger" title="Project not created">
            {error.message}
          </Alert>
        ) : null}
        <TextField
          label="Name"
          value={name}
          maxLength={80}
          onValueChange={(v) => {
            setName(v);
            if (errors.name && v.trim()) setErrors((e) => ({ ...e, name: undefined }));
          }}
          validate={nameError}
          error={errors.name}
          autoComplete="off"
          data-autofocus
        />
        <Select
          label="Entity"
          options={ENTITY_OPTIONS}
          value={choice}
          onChange={(e) => setChoice(e.target.value as EntityChoice)}
        />
        <TextArea label="Description" optional value={description} onValueChange={setDescription} limit={2000} maxRows={6} rows={3} />
        {peopleRes.status === "loading" ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading people">
            <Skeleton width={80} />
            <Skeleton shape="block" height={40} />
          </div>
        ) : peopleRes.status === "error" ? (
          <Alert
            tone="danger"
            title="Could not load people"
            actions={
              <Button size="sm" onClick={peopleRes.reload}>
                Retry
              </Button>
            }
          >
            {peopleRes.error.message}
          </Alert>
        ) : (
          <>
            <Select
              label="Lead"
              placeholder="Choose a lead"
              options={active.map((p) => ({ value: p.id, label: `${p.name}, ${p.role.name}` }))}
              value={leadId}
              onChange={(e) => {
                setLeadId(e.target.value);
                setErrors((x) => ({ ...x, lead: undefined }));
              }}
              error={errors.lead}
              hint={
                viewerIsLead
                  ? "You lead it, so the first member you add becomes the Overseer."
                  : "You become the Overseer. Change project roles later in Settings."
              }
            />
            <div className="flex flex-col gap-2">
              <span className="bb-label" id="new-project-members">
                Members <span className="bb-muted font-normal normal-case">(optional)</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5" aria-labelledby="new-project-members" role="group">
                {memberIds.map((id) => {
                  const p = byId(id);
                  return p ? (
                    <Chip key={id} label={p.name} swatch={p.role.color} onRemove={() => setMemberIds((m) => m.filter((x) => x !== id))} />
                  ) : null;
                })}
                <Menu
                  label="Add members"
                  searchPlaceholder="Search people"
                  emptyText="Nobody matches"
                  items={candidates.map((p) => ({
                    id: p.id,
                    kind: "checkbox" as const,
                    label: p.name,
                    description: p.role.name,
                    leading: <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} size="sm" />,
                    checked: memberIds.includes(p.id),
                    onSelect: () =>
                      setMemberIds((m) => (m.includes(p.id) ? m.filter((x) => x !== p.id) : [...m, p.id])),
                  }))}
                  trigger={
                    <Button size="sm" variant="secondary" icon={UserPlus}>
                      Add members
                    </Button>
                  }
                />
              </div>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
