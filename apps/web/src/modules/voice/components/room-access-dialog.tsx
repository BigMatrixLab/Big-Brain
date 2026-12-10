"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { VoiceAudience, VoiceChannel } from "@big-brain/types";
import { Alert, Button, Modal, Select, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PeoplePicker } from "@/modules/chat/components/people-picker";

const AUDIENCES: { value: VoiceAudience; label: string }[] = [
  { value: "everyone", label: "Everyone at Company and Lab" },
  { value: "solutions", label: "Company only" },
  { value: "lab", label: "Lab only" },
  { value: "project", label: "A project's members" },
  { value: "people", label: "Only people I choose" },
];

export interface RoomAccessDialogProps {
  channel: VoiceChannel;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Admins and Superadmins: who may use a meeting room. Its audience, the people on an invite-only room's list, and
 * people blocked whatever the audience. Admins and Superadmins can always join unless blocked; Superadmins cannot
 * be blocked. Saving sends anyone inside who may no longer use the room out, and is audited.
 */
export function RoomAccessDialog({ channel, onClose, onSaved }: RoomAccessDialogProps) {
  const { toast } = useToast();
  const current = useResource(() => api.voice.roomAccess(channel.id), [channel.id]);
  const people = useResource(() => api.chat.people(), []);
  const projects = useResource(() => api.projects.list(), []);
  const [audience, setAudience] = useState<VoiceAudience>("everyone");
  const [projectId, setProjectId] = useState("");
  const [allowed, setAllowed] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (current.status !== "ready") return;
    setAudience(current.data.audience);
    setProjectId(current.data.projectId ?? "");
    setAllowed(current.data.allowed.map((p) => p.id));
    setBlocked(current.data.blocked.map((p) => p.id));
  }, [current.status, current.data]);

  const save = async () => {
    if (audience === "project" && !projectId) return setProblem("Choose the project.");
    if (audience === "people" && allowed.length === 0) return setProblem("Choose at least one person who may join.");
    setBusy(true);
    setProblem(null);
    try {
      await api.voice.setRoomAccess(channel.id, { audience, projectId: audience === "project" ? projectId : null, allowedIds: audience === "people" ? allowed : [], blockedIds: blocked });
      toast({ title: `Access to ${channel.name} saved`, description: "Anyone inside who may no longer use it was sent out. Saved to the audit log." });
      onSaved();
      onClose();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const everyone = people.status === "ready" ? people.data : [];
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={ShieldCheck}
      title={`Who can use ${channel.name}`}
      className="w-[560px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" icon={ShieldCheck} busy={busy} busyLabel="Saving..." disabled={current.status !== "ready"} onClick={() => void save()}>
            Save access
          </Button>
        </>
      }
    >
      {current.status === "loading" ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading who can use the room">
          <Skeleton height={44} />
          <Skeleton shape="block" height={160} />
        </div>
      ) : current.status === "error" ? (
        <Alert tone="danger" title="Could not load the room's access">
          {current.error.message}
        </Alert>
      ) : (
        <div className="flex flex-col gap-4">
          <Select
            label="Who can join"
            value={audience}
            onChange={(e) => {
              setAudience(e.target.value as VoiceAudience);
              setProblem(null);
            }}
            options={AUDIENCES}
            hint="Admins and Superadmins can always join, unless they are blocked."
          />
          {audience === "project" ? (
            <Select
              label="Project"
              value={projectId}
              placeholder="Choose a project"
              onChange={(e) => setProjectId(e.target.value)}
              options={(projects.status === "ready" ? projects.data : []).map((p) => ({ value: p.id, label: p.name }))}
            />
          ) : null}
          {audience === "people" ? (
            <PeoplePicker compact legend="People who can join" people={everyone.filter((p) => !blocked.includes(p.id))} selected={allowed} onChange={setAllowed} />
          ) : null}
          <PeoplePicker
            compact
            tone="danger"
            legend="Blocked people"
            description="Tick someone to block them: they cannot see or join this room, whoever it is open to. Superadmins cannot be blocked."
            people={everyone.filter((p) => !(audience === "people" && allowed.includes(p.id)) && !current.data.cannotBlockIds.includes(p.id))}
            selected={blocked}
            onChange={setBlocked}
          />
          <p className="bb-muted m-0 text-[13px]">Anyone in the room who may no longer use it is sent out when you save.</p>
          {problem ? (
            <Alert tone="danger" title="Could not save the access">
              {problem}
            </Alert>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
