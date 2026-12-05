"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Headphones } from "lucide-react";
import type { PersonRef } from "@big-brain/types";
import { Alert, Button, Modal, Note, Switch } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { useVoice } from "@/modules/voice/components/voice-provider";
import { INSTANT_MEETING_MAX, instantMeetingProblem } from "../lib/instant-meeting";
import { PeoplePicker } from "./people-picker";

export interface InstantMeetingDialogProps {
  open: boolean;
  onClose: () => void;
  /** Everyone who can be called, the viewer left out. */
  people: PersonRef[];
}

/**
 * Meet now: no planning. Opens (or reuses) the group message with the people picked,
 * rings each of them on every device, and puts the caller in its voice room.
 */
export function InstantMeetingDialog({ open, onClose, people }: InstantMeetingDialogProps) {
  const router = useRouter();
  const { startCall } = useVoice();
  const [ids, setIds] = useState<string[]>([]);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setIds([]);
    setCamera(false);
    setError(undefined);
    setFailed(undefined);
  }, [open]);

  const start = async () => {
    const problem = instantMeetingProblem(ids);
    setError(problem);
    if (problem) return;
    setBusy(true);
    setFailed(undefined);
    try {
      const dm = await api.chat.startDm(ids);
      onClose();
      router.push(routes.voice(dm.id));
      await startCall(dm.id, camera);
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
      icon={Headphones}
      title="Start a meeting now"
      className="bb-cardsheet w-[520px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Headphones} busy={busy} busyLabel="Starting..." onClick={() => void start()}>
            Start meeting
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Note size="small">Everyone you pick gets a call on their phone and computer right away. Nothing is scheduled.</Note>
        <PeoplePicker
          label="People to call"
          emptyHint={`Nobody yet. Pick up to ${INSTANT_MEETING_MAX} people.`}
          candidates={people}
          value={ids}
          onChange={(next) => {
            setIds(next);
            if (error) setError(instantMeetingProblem(next));
          }}
          error={error}
        />
        <Switch label="Start with my camera on" checked={camera} onCheckedChange={setCamera} />
        {failed ? (
          <Alert tone="danger" title="Could not start the meeting">
            {failed}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
