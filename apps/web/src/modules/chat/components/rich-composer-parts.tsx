"use client";

import { useRef } from "react";
import { AtSign, FileText, Paperclip, SmilePlus, Volume2, X } from "lucide-react";
import { IconButton, Tooltip, cx, type ComposerAttachment } from "@big-brain/ui";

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
    <div className="flex flex-wrap gap-1.5 px-3.5 pt-2" role="list" aria-label="Files to send">
      {attachments.map((file) => (
        <span key={file.id} role="listitem" className={cx("bb-chip max-w-full", file.status === "failed" && "text-danger")}>
          {file.status === "uploading" ? <span className="bb-spin" aria-hidden /> : <FileText className="bb-ico" aria-hidden />}
          <span className="truncate">{file.name}</span>
          {file.status === "uploading" && <span className="bb-muted">Uploading</span>}
          {file.status === "failed" && <span>Upload failed</span>}
          {onRemove && (
            <button type="button" aria-label={`Remove ${file.name}`} title={`Remove ${file.name}`} onClick={() => onRemove(file.id)}>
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
  accept?: string;
  onAttachFiles?: (files: File[]) => void;
  onMention?: () => void;
  onEmoji?: () => void;
  onGif?: () => void;
  onSound?: () => void;
}

/** Attach, Mention, Emoji, GIF and Sound effect, in the order the old Composer shows them. */
export function ComposerButtons({ disabled, accept, onAttachFiles, onMention, onEmoji, onGif, onSound }: ComposerButtonsProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      {onAttachFiles && (
        <>
          <IconButton label="Attach file" icon={Paperclip} size="sm" disabled={disabled} onClick={() => fileRef.current?.click()} />
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={accept}
            className="bb-sr"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0 && !disabled) onAttachFiles(files);
              e.target.value = "";
            }}
          />
        </>
      )}
      {onMention && <IconButton label="Mention someone" icon={AtSign} size="sm" disabled={disabled} onClick={onMention} />}
      {onEmoji && <IconButton label="Emoji" icon={SmilePlus} size="sm" disabled={disabled} onClick={onEmoji} />}
      {onGif && (
        <Tooltip content="GIF" describe={false}>
          <button type="button" className="bb-btn bb-btn--ghost bb-btn--sm" aria-label="GIF" disabled={disabled} onClick={onGif}>
            GIF
          </button>
        </Tooltip>
      )}
      {onSound && <IconButton label="Sound effect" icon={Volume2} size="sm" disabled={disabled} onClick={onSound} />}
    </>
  );
}
