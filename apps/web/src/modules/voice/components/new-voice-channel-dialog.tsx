"use client";

import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import type { VoiceChannel } from "@big-brain/types";
import { Alert, Button, Modal, Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";

type Scope = "both" | "solutions" | "lab";

export interface NewVoiceChannelDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (channel: VoiceChannel) => void;
}

/** Admins and Superadmins: a new voice channel, for one project's members or for Company, Lab or both. */
export function NewVoiceChannelDialog({ open, onClose, onCreated }: NewVoiceChannelDialogProps) {
  const projects = useResource(() => (open ? api.projects.list() : Promise.resolve([])), [open]);
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [scope, setScope] = useState<Scope>("both");
  const [nameError, setNameError] = useState<string | undefined>();
  const [failed, setFailed] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setProjectId("");
    setScope("both");
    setNameError(undefined);
    setFailed(undefined);
  }, [open]);

  const checkName = (value: string) => (value.trim() ? (value.trim().length > 60 ? "Keep the name under 60 characters." : undefined) : "Enter a voice channel name.");

  const create = async () => {
    const problem = checkName(name);
    setNameError(problem);
    if (problem) return;
    setBusy(true);
    setFailed(undefined);
    try {
      onCreated(await api.voice.createChannel({ name: name.trim(), projectId: projectId || null, entityScope: projectId || scope === "both" ? null : scope }));
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={Volume2}
      title="Add a voice channel"
      className="w-[480px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Volume2} busy={busy} busyLabel="Adding..." onClick={() => void create()}>
            Add voice channel
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="Name"
          value={name}
          onValueChange={(v) => {
            setName(v);
            if (nameError) setNameError(checkName(v));
          }}
          onBlur={() => setNameError(checkName(name))}
          error={nameError}
          placeholder="Standup room"
          maxLength={60}
        />
        <Select
          label="Project"
          optional
          placeholder="No project, open to a whole entity"
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          options={(projects.status === "ready" ? projects.data : []).map((p) => ({ value: p.id, label: p.name }))}
          hint="A project's voice channel is only for its members, plus Admins and Superadmins."
        />
        {projectId ? null : (
          <Select
            label="Who can join"
            value={scope}
            onChange={(e) => setScope(e.target.value as Scope)}
            options={[
              { value: "both", label: "Everyone at Company and Lab" },
              { value: "solutions", label: "Company only" },
              { value: "lab", label: "Lab only" },
            ]}
          />
        )}
        {failed ? (
          <Alert tone="danger" title="Could not add the voice channel">
            {failed}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
