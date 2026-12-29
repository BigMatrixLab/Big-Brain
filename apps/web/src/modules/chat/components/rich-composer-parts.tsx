"use client";

import { FileText, SmilePlus, Video, Volume2, X } from "lucide-react";
import { IconButton, cx, type ComposerAttachment } from "@big-brain/ui";
import { AttachMenu } from "./attach-menu";

/** Files chosen for this message, as removable chips above the text. */
export function AttachmentChips({
  attachments,
  onRemove,
}: {
  attachments: readonly ComposerAttachment[];
  onRemove?: (id: string) => void;
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5 px-3.5 pt-2" role="list" aria-label="Files to send">
      {attachments.map((file) => (
        <span key={file.id} role="listitem" className={cx("bb-chip min-w-0 max-w-full", file.status === "failed" && "text-danger")}>
          {file.status === "uploading" ? <span className="bb-spin" aria-hidden /> : <FileText className="bb-ico" aria-hidden />}
          <span className="min-w-0 truncate">{file.name}</span>
          {file.status === "uploading" && <span className="bb-muted">Uploading</span>}
          {file.status === "failed" && <span>Upload failed</span>}
          {onRemove && (
            <button type="button" className="shrink-0" aria-label={`Remove ${file.name}`} title={`Remove ${file.name}`} onClick={() => onRemove(file.id)}>
              <X className="bb-ico" aria-hidden />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

export interface ComposerButtonsProps {
  disabled?: boolean;
  /** Not used: the + menu sets what each choice accepts. */
  accept?: string;
  onAttachFiles?: (files: File[]) => void;
  onEmoji?: () => void;
  onClips?: () => void;
  onSound?: () => void;
  /** Adds Poll to the + menu. */
  onPoll?: () => void;
  onCommands?: () => void;
}

/** Attach, Emoji, Clips and Sound effect. Typing "@" opens the people menu. */
export function ComposerButtons({ disabled, onAttachFiles, onEmoji, onClips, onSound, onPoll, onCommands }: ComposerButtonsProps) {
  return (
    <>
      {onAttachFiles && <AttachMenu disabled={disabled} onAttachFiles={onAttachFiles} onPoll={onPoll} onCommands={onCommands} />}
      {onEmoji && <IconButton label="Emoji" icon={SmilePlus} size="sm" disabled={disabled} onClick={onEmoji} />}
      {onClips && <IconButton label="Send a clip" icon={Video} size="sm" disabled={disabled} onClick={onClips} />}
      {onSound && <IconButton label="Sound effect" icon={Volume2} size="sm" disabled={disabled} onClick={onSound} />}
    </>
  );
}
