"use client";

import { useState } from "react";
import { CircleAlert, RotateCcw, UserCog } from "lucide-react";
import type { FundTrackerAccess } from "@big-brain/types";
import { Alert, Button, LoadingRegion, Modal, Note, Skeleton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { PeoplePicker } from "@/modules/meetings/components/people-picker";

/**
 * Superadmins: choose the Members and Admins who use the Fund tracker. They can add, edit, move and archive calls
 * and their files; approving a call (it opens a fund in Finance) stays with Superadmins.
 */
export function AccessDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (next: FundTrackerAccess) => void }) {
  if (!open) return null;
  return <AccessForm onClose={onClose} onSaved={onSaved} />;
}

function AccessForm({ onClose, onSaved }: { onClose: () => void; onSaved: (next: FundTrackerAccess) => void }) {
  const access = useResource(() => api.fundTracker.access(), []);
  const [ids, setIds] = useState<string[] | null>(null);
  const [save, saving] = useAction((userIds: string[]) => api.fundTracker.setAccess(userIds));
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
      title="Who can use the Fund tracker"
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
          People you add see the Fund tracker in their sidebar. They can add calls, edit them, move them between lanes, attach files and archive them. Only
          Superadmins approve a call, because approving opens a fund in Finance.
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
          <PeoplePicker label="Has access" candidates={access.data.candidates} value={chosen} onChange={setIds} emptyHint="Nobody yet. Only Superadmins use the Fund tracker." countWord="with access" />
        )}
        <Note>Superadmins always have the Fund tracker, so they are not listed. A change takes effect the next time someone opens a page.</Note>
        {saving.error ? (
          <Alert tone="danger" title="Could not save access">
            {saving.error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
