"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Clip } from "@big-brain/types";
import { ProgressBar, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { deleteProgressLabel } from "@/shared/clips/clip-format";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";

export interface DeleteClipsDialogProps {
  /** The clips to delete. Null closes the dialog. */
  clips: Clip[] | null;
  onClose: () => void;
  /** Called with the ids that were deleted. */
  onDeleted: (ids: string[]) => void;
}

/** Deleting a clip removes its video file, so it cannot be undone: a confirm dialog that repeats the verb. */
export function DeleteClipsDialog({ clips, onClose, onDeleted }: DeleteClipsDialogProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = clips ?? [];
  const many = list.length > 1;

  const close = () => {
    if (busy) return;
    setError(null);
    setProgress(null);
    onClose();
  };

  const confirm = async () => {
    if (busy || list.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const ids = list.map((c) => c.id);
      if (many) {
        setProgress({ done: 0, total: ids.length });
        const removed = await api.clips.removeMany(ids, (done: number, total: number) => setProgress({ done, total }));
        toast({ title: removed === 1 ? "1 clip deleted" : `${removed} clips deleted` });
      } else {
        await api.clips.remove(ids[0] as string);
        toast({ title: "Clip deleted" });
      }
      onDeleted(ids);
      setProgress(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Could not delete. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmModal
      open={clips !== null}
      onClose={close}
      icon={Trash2}
      danger
      title={many ? `Delete ${list.length} clips?` : "Delete clip?"}
      confirmLabel={many ? `Delete ${list.length} clips` : "Delete clip"}
      busy={busy}
      busyLabel="Deleting..."
      error={error}
      onConfirm={() => void confirm()}
    >
      <p className="m-0">
        {many ? "These clips and their video files will be deleted." : `"${list[0]?.title ?? ""}" and its video file will be deleted.`} This cannot be undone. Clips already sent in chat will show "This clip was
        removed."
      </p>
      {progress ? <ProgressBar className="mt-3" label={deleteProgressLabel(progress.done, progress.total)} value={(progress.done / Math.max(1, progress.total)) * 100} /> : null}
    </ConfirmModal>
  );
}
