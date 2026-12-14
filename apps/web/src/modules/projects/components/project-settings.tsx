"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Archive, Settings, Undo2, UserPlus, Users, X } from "lucide-react";
import type { Project, ProjectRole } from "@big-brain/types";
import { Alert, Avatar, Button, cx, IconButton, Menu, Note, Panel, RoleBadge, Select, SelectControl, TextArea, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { ENTITY_OPTIONS, PROJECT_ROLE_LABEL, entityChoice, entityIdsFor, plural, sortMembers, type EntityChoice } from "../lib/project";
import { PersonName } from "./bits";

export interface ProjectSettingsProps {
  project: Project;
  onChange: (project: Project) => void;
}

const nameError = (value: string) => (value.trim() ? undefined : "Type a name for the project.");

/** Leads, the Overseer, Admins and Superadmins: details, members and project roles, archive. */
export function ProjectSettings({ project, onChange }: ProjectSettingsProps) {
  const archived = project.status === "archived";
  return (
    // Two columns on wide screens: Details with Archive under it on the left; Members on the right takes the
    // height its list needs, down to the bottom of the window at most, and scrolls inside past that.
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      {archived ? (
        <Alert tone="attention" title="This project is archived" icon={Archive} className="lg:col-span-2">
          Restore it to change its details or members.
        </Alert>
      ) : null}
      <DetailsPanel key={`${project.id}-${project.updatedAt}`} project={project} onChange={onChange} />
      <MembersPanel project={project} onChange={onChange} />
      <ArchivePanel project={project} onChange={onChange} />
    </div>
  );
}

const WIDE = "(min-width: 1024px)";
/** True where Members sits beside Details (1024px and up). Below that the list is part of the page, not a scroll box. */
function useWideLayout(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const q = window.matchMedia(WIDE);
      q.addEventListener("change", onChange);
      return () => q.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

function DetailsPanel({ project, onChange }: ProjectSettingsProps) {
  const { toast } = useToast();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [choice, setChoice] = useState<EntityChoice>(entityChoice(project.entityIds));
  const [nameErr, setNameErr] = useState<string | undefined>();
  const [save, { busy, error }] = useAction((input: Parameters<typeof api.projects.update>[1]) => api.projects.update(project.id, input));
  const archived = project.status === "archived";
  const dirty = name.trim() !== project.name || description.trim() !== project.description || choice !== entityChoice(project.entityIds);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const err = nameError(name);
    setNameErr(err);
    if (err) return;
    const next = await save({ name: name.trim(), description: description.trim(), entityIds: entityIdsFor(choice) });
    if (next) {
      onChange(next);
      toast({ title: "Settings saved" });
    }
  };

  return (
    <Panel title="Details" icon={Settings} headingLevel={2}>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {error ? (
          <Alert tone="danger" title="Settings not saved">
            {error.message}
          </Alert>
        ) : null}
        <TextField
          label="Name"
          value={name}
          maxLength={80}
          disabled={archived}
          onValueChange={(v) => {
            setName(v);
            if (nameErr && v.trim()) setNameErr(undefined);
          }}
          validate={nameError}
          error={nameErr}
        />
        <TextArea label="Description" optional value={description} onValueChange={setDescription} disabled={archived} limit={2000} maxRows={8} rows={3} />
        <Select
          label="Entity"
          options={ENTITY_OPTIONS}
          value={choice}
          disabled={archived}
          onChange={(e) => setChoice(e.target.value as EntityChoice)}
        />
        <div>
          <Button type="submit" busy={busy} busyLabel="Saving..." disabled={archived || !dirty}>
            Save changes
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function MembersPanel({ project, onChange }: ProjectSettingsProps) {
  const { toast } = useToast();
  const { viewer } = useViewer();
  const people = useResource(() => api.people.list(), []);
  const archived = project.status === "archived";
  const [busy, setBusy] = useState(false);

  const act = async (call: () => Promise<Project>, success?: (p: Project) => void) => {
    setBusy(true);
    try {
      const next = await call();
      onChange(next);
      success?.(next);
    } catch (err) {
      toast({ tone: "danger", title: "Members not changed", description: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(false);
    }
  };

  const remove = (personId: string, name: string, role: ProjectRole) =>
    act(
      () => api.projects.removeMember(project.id, personId),
      () =>
        toast({
          title: `Removed ${name}`,
          description: "Their cards and comments stay.",
          onUndo: () => void act(() => api.projects.addMember(project.id, personId, role)),
        }),
    );

  const wide = useWideLayout();
  const candidates =
    people.status === "ready"
      ? people.data
          .filter((p) => p.status === "active" && !project.members.some((m) => m.person.id === p.id))
          .sort((a, b) => a.name.localeCompare(b.name))
      : [];

  return (
    <Panel
      title="Members and project roles"
      icon={Users}
      headingLevel={2}
      meta={plural(project.members.length, "person", "people")}
      className="bb-fill-below-lg lg:row-span-2 lg:self-start"
      bodyClassName="standard:p-0"
      fit={wide ? "viewport" : undefined}
      actions={
        archived ? undefined : (
          <Menu
            label="Add member"
            align="end"
            searchPlaceholder="Search people"
            emptyText={people.status === "loading" ? "Loading people..." : people.status === "error" ? "Could not load people" : "Everyone is already a member"}
            items={candidates.map((p) => ({
              id: p.id,
              label: p.name,
              description: p.role.name,
              leading: <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} size="sm" />,
              onSelect: () =>
                void act(
                  () => api.projects.addMember(project.id, p.id, "member"),
                  () => toast({ title: `Added ${p.name}`, description: "They can now see the project and its channel." }),
                ),
            }))}
            trigger={
              <Button size="sm" variant="secondary" icon={UserPlus} busy={busy}>
                Add member
              </Button>
            }
          />
        )
      }
    >
      <div className="bb-projset__note px-4 pb-3 standard:border-b standard:border-separator">
        <Note size="small">Leads and the Overseer manage the project; it has exactly one Overseer.</Note>
      </div>
      <ul className="m-0 flex list-none flex-col p-0 standard:divide-y standard:divide-separator">
        {sortMembers(project.members).map((m) => (
          <li key={m.person.id} className={cx("bb-listrow flex flex-wrap items-center gap-x-3 gap-y-2 standard:px-4 standard:py-2.5", m.projectRole === "lead" ? "is-due-soon" : m.projectRole === "overseer" ? "is-done" : undefined)}>
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <PersonName person={m.person} />
              <RoleBadge role={m.person.role} />
              {m.person.id === viewer.id ? <span className="type-meta text-text-muted">You</span> : null}
            </span>
            <span className="flex w-full items-center gap-1 sm:w-auto">
              <SelectControl
                className="min-w-0 flex-1 sm:w-36 sm:flex-none"
                aria-label={`Project role for ${m.person.name}`}
                value={m.projectRole}
                disabled={archived}
                options={(["lead", "overseer", "member"] as const).map((r) => ({ value: r, label: PROJECT_ROLE_LABEL[r] }))}
                onChange={(e) => {
                  const role = e.target.value as ProjectRole;
                  void act(
                    () => api.projects.setMemberRole(project.id, m.person.id, role),
                    () => toast({ title: `${m.person.name} is now ${PROJECT_ROLE_LABEL[role]}` }),
                  );
                }}
              />
              {archived ? null : (
                <IconButton
                  label={`Remove ${m.person.name} from the project`}
                  tooltip="Remove from project"
                  icon={X}
                  size="sm"
                  onClick={() => void remove(m.person.id, m.person.name, m.projectRole)}
                />
              )}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ArchivePanel({ project, onChange }: ProjectSettingsProps) {
  const { toast } = useToast();
  const archived = project.status === "archived";
  const [archive, archiveState] = useAction(() => api.projects.archive(project.id));
  const [restore, restoreState] = useAction(() => api.projects.restore(project.id));

  const doArchive = async () => {
    const next = await archive();
    if (!next) return;
    onChange(next);
    toast({
      title: "Project archived",
      description: "Its board is read-only now. Nothing was deleted.",
      onUndo: () =>
        void api.projects
          .restore(project.id)
          .then(onChange)
          .catch((err: unknown) => toast({ tone: "danger", title: "Project not restored", description: err instanceof Error ? err.message : undefined })),
    });
  };

  const doRestore = async () => {
    const next = await restore();
    if (!next) return;
    onChange(next);
    toast({ title: "Project restored", description: "Members can work on its board again." });
  };

  const error = archiveState.error ?? restoreState.error;
  return (
    // A line under Details, not a card of its own: the explanation and the button. Top-aligned, Details' width.
    <section aria-label={archived ? "Restore project" : "Archive project"} className="bb-projset__archive flex w-full min-w-0 flex-col gap-3 self-start">
      {error ? (
        <Alert tone="danger" title={archived ? "Project not restored" : "Project not archived"}>
          {error.message}
        </Alert>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6">
        <p className="m-0 min-w-0 flex-1 text-[14px]">
          <span className="bb-projset__archivetitle">{archived ? "Restore project" : "Archive project"}</span>
          <span className="bb-muted">
            {archived
              ? "Brings the project back to the active list and lets members change its board again."
              : "Moves the project out of the active list and makes its board read-only. Nothing is deleted, and you can restore it at any time."}
          </span>
        </p>
        {archived ? (
          <Button className="max-sm:w-full" variant="solid" icon={Undo2} onClick={() => void doRestore()} busy={restoreState.busy} busyLabel="Restoring...">
            Restore project
          </Button>
        ) : (
          <Button className="max-sm:w-full" variant="danger" icon={Archive} onClick={() => void doArchive()} busy={archiveState.busy} busyLabel="Archiving...">
            Archive project
          </Button>
        )}
      </div>
    </section>
  );
}
