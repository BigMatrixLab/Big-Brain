"use client";

import { Archive } from "lucide-react";
import { Button, Modal } from "@big-brain/ui";

interface ArchiveChannelDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  memberCount: number;
  archiving: boolean;
  onArchive: () => void;
}

/** Superadmins: confirm archiving a channel (read-only, nothing deleted). */
export function ArchiveChannelDialog({ open, onClose, title, memberCount, archiving, onArchive }: ArchiveChannelDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Archive ${title}?`}
      icon={Archive}
      iconTone="danger"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" icon={Archive} busy={archiving} busyLabel="Archiving..." onClick={onArchive}>
            Archive channel
          </Button>
        </>
      }
    >
      <p className="m-0">
        Nobody can post, react or pin in {title} after this. Its {memberCount} members can still read it, and its messages stay in search. Nothing is
        deleted, and you can restore it from this menu at any time.
      </p>
    </Modal>
  );
}
