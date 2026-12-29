"use client";

import { useState } from "react";
import { CircleAlert, RotateCcw, UserCog } from "lucide-react";
import type { GitOrganizerAccess } from "@big-brain/types";
import { Alert, Button, LoadingRegion, Modal, Note, Skeleton } from "@big-brain/ui";
import { PeoplePicker } from "@/modules/meetings/components/people-picker";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";

/** Superadmins: who uses the Git Organizer. Admins and Superadmins start with it, and it can be taken from them too. */
export function AccessDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (next: GitOrganizerAccess) => void }) {
  const access = useResource(() => api.gitOrganizer.access(), []);
  const [ids, setIds] = useState<string[] | null>(null);
  const [save, saving] = useAction((userIds: string[]) => api.gitOrganizer.setAccess(userIds));
  const chosen = ids ?? (access.status === "ready" ? access.data.people.map((p) => p.id) : []);

  const submit = async () => {
    const next = await save(chosen);
    if (!next) return;
    onSaved(next);
    onClose();
  };

  return (
    <Modal
      open
      onClose={saving.busy ? () => undefined : onClose}
      icon={UserCog}
      title="Who can use the Git Organizer"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving.busy}>
            Cancel
          </Button>
          <Button variant="solid" busy={saving.busy} busyLabel="Saving..." disabled={access.status !== "ready"} onClick={() => void submit()}>
            Save access
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0">
          Everyone on the list sees all repositories, private ones included, and can organize them. Admins and Superadmins start on the list. Remove
          anyone to take their access away.
        </p>
        {access.status === "loading" ? (
          <LoadingRegion label="Loading who has access" className="flex flex-col gap-2">
            <Skeleton width="40%" />
            <Skeleton shape="block" height={44} />
          </LoadingRegion>
        ) : access.status === "error" ? (
          <Alert
            tone="danger"
            icon={CircleAlert}
            title="Could not load who has access"
            actions={
              <Button size="sm" icon={RotateCcw} onClick={access.reload}>
                Retry
              </Button>
            }
          >
            {access.error.message}
          </Alert>
        ) : (
          <PeoplePicker label="Has access" candidates={access.data.candidates} value={chosen} onChange={setIds} emptyHint="Nobody but you." countWord="with access" />
        )}
        <Note>You always keep your own access, so you are not listed. This does not change what anyone can do on GitHub itself.</Note>
        {saving.error ? (
          <Alert tone="danger" title="Could not save access">
            {saving.error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
