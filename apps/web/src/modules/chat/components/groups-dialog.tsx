"use client";

import { useState } from "react";
import { ArrowLeft, Pencil, Plus, Trash2, Users } from "lucide-react";
import type { ChatPerson, ChatUserGroup } from "@big-brain/types";
import { Alert, Button, Checkbox, EmptyState, Modal, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { PeoplePicker } from "./people-picker";
import { refreshChatGroups, useChatGroups } from "./use-chat-groups";

/** "Lab team" to "lab-team": the handle people type after "@". */
export function handleFromName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

/** User groups: anyone can add, change and delete them. Typing @handle in a message mentions every member. */
export function GroupsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <GroupsBody onClose={onClose} /> : null;
}

type Mode = { kind: "list" } | { kind: "form"; group: ChatUserGroup | null };

function GroupsBody({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  return (
    <Modal open onClose={onClose} title={mode.kind === "list" ? "User groups" : mode.group ? `Change @${mode.group.handle}` : "New group"} icon={Users}>
      {mode.kind === "list" ? <GroupList onNew={() => setMode({ kind: "form", group: null })} onEdit={(group) => setMode({ kind: "form", group })} onClose={onClose} /> : <GroupForm group={mode.group} onDone={() => setMode({ kind: "list" })} />}
    </Modal>
  );
}

function GroupList({ onNew, onEdit, onClose }: { onNew: () => void; onEdit: (group: ChatUserGroup) => void; onClose: () => void }) {
  const groups = useChatGroups();
  return (
    <div className="flex flex-col gap-3">
      <p className="bb-muted m-0 text-[13px]">Type @ and the group name in a message to mention everyone in it who can see the channel. Anyone can change a group.</p>
      {groups.length === 0 ? (
        <EmptyState icon={Users} title="No groups yet" headingLevel={3}>
          Make one for a team, such as leads or lab-team.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {groups.map((group) => (
            <li key={group.id} className="flex items-center gap-2 rounded-card border border-separator bg-surface-raised p-3">
              <div className="min-w-0 flex-1">
                <p className="type-ui m-0 text-text">
                  {group.name} <span className="bb-muted">@{group.handle}</span>
                </p>
                <p className="type-meta m-0 text-text-muted">
                  {group.memberIds.length} {group.memberIds.length === 1 ? "person" : "people"}
                </p>
              </div>
              <Button size="sm" variant="secondary" icon={Pencil} aria-label={`Change group ${group.name}`} onClick={() => onEdit(group)}>
                Change
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
        <Button variant="solid" icon={Plus} onClick={onNew}>
          New group
        </Button>
      </div>
    </div>
  );
}

function GroupForm({ group, onDone }: { group: ChatUserGroup | null; onDone: () => void }) {
  const { toast } = useToast();
  const { viewer } = useViewer();
  const people = useResource(() => api.chat.people(), []);
  const [name, setName] = useState(group?.name ?? "");
  const [handle, setHandle] = useState(group?.handle ?? "");
  const [handleTouched, setHandleTouched] = useState(Boolean(group));
  const [members, setMembers] = useState<string[]>(group ? group.memberIds.filter((id) => id !== viewer.id) : []);
  const [includeMe, setIncludeMe] = useState(group ? group.memberIds.includes(viewer.id) : false);
  const [errors, setErrors] = useState<{ name?: string; handle?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const found: typeof errors = {};
    if (!name.trim()) found.name = "Name the group, for example Leads.";
    if (!group && !/^[a-z0-9][a-z0-9_-]{1,29}$/.test(handle)) found.handle = "Use 2 to 30 lowercase letters, numbers, dashes or underscores, for example lab-team.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const memberIds = includeMe ? [...members, viewer.id] : members;
    setBusy(true);
    try {
      if (group) await api.chat.updateGroup(group.id, { name, memberIds });
      else await api.chat.createGroup({ name, handle, memberIds });
      await refreshChatGroups();
      toast({ title: group ? `Saved @${group.handle}` : `Made @${handle}`, tone: "success" });
      onDone();
    } catch (e) {
      setErrors({ form: e instanceof Error && e.message ? e.message : "Could not save the group. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!group || busy) return;
    setBusy(true);
    try {
      await api.chat.deleteGroup(group.id);
      await refreshChatGroups();
      toast({ title: `Deleted @${group.handle}` });
      onDone();
    } catch {
      setErrors({ form: "Could not delete the group. Try again in a moment." });
    } finally {
      setBusy(false);
    }
  };

  const list: ChatPerson[] = people.status === "ready" ? people.data : [];
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {errors.form ? <Alert tone="danger" title={errors.form} /> : null}
      <TextField
        label="Name"
        value={name}
        error={errors.name}
        placeholder="Leads"
        maxLength={60}
        onValueChange={(v) => {
          setName(v);
          if (!handleTouched) setHandle(handleFromName(v));
        }}
        data-autofocus
      />
      <TextField
        label="Handle"
        value={handle}
        error={errors.handle}
        disabled={Boolean(group)}
        hint={group ? "The handle cannot change." : "People type @ and this to mention the group."}
        placeholder="leads"
        maxLength={30}
        onValueChange={(v) => {
          setHandleTouched(true);
          setHandle(v.toLowerCase());
        }}
      />
      <Checkbox label="Include me" checked={includeMe} onCheckedChange={setIncludeMe} />
      {people.status === "loading" ? <p className="bb-muted m-0 text-[13px]">Loading people...</p> : null}
      {people.status === "error" ? <Alert tone="danger" title="Could not load people" actions={<Button size="sm" onClick={people.reload}>Retry</Button>} /> : null}
      {people.status === "ready" ? <PeoplePicker legend="People" people={list} selected={members} onChange={setMembers} compact /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {group ? (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} disabled={busy}>
              Delete group
            </Button>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={ArrowLeft} onClick={onDone}>
            Back
          </Button>
          <Button type="submit" variant="solid" busy={busy} busyLabel="Saving...">
            {group ? "Save group" : "Make group"}
          </Button>
        </div>
      </div>
    </form>
  );
}
