"use client";

import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Trash2, Volume2 } from "lucide-react";
import { formatDateTime, formatTime } from "@big-brain/shared";
import { Avatar, Button, ChatMessage, cx, type MessageMention, type WorkAttachment } from "@big-brain/ui";
import type { ViewMessage } from "../lib/chat-view";
import { api } from "@/shared/api/client";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { canPreview, previewKind } from "@/shared/files/preview-kinds";
import { ChatImage } from "./chat-image";
import { useFormatShortcuts } from "../lib/use-format-shortcuts";
import type { FormatResult } from "../lib/format-text";
import { playSoundEffect } from "../lib/sound";
import { PersonLink } from "@/shared/people/person-link";

export interface MessageHandlers {
  onToggleReaction: (messageId: string, emoji: string) => void;
  onAddReaction: (messageId: string) => void;
  onReply?: (messageId: string) => void;
  onPin: (messageId: string, pinned: boolean) => void;
  onCopyLink: (messageId: string) => void;
  /** Project channels only: makes a card from the message. */
  onCreateCard?: (messageId: string) => void;
  onEdit: (messageId: string) => void;
  onDelete: (messageId: string) => void;
  onRetry: (clientId: string) => void;
  onDiscard: (clientId: string) => void;
  onSaveEdit: (messageId: string, text: string) => Promise<boolean>;
  onCancelEdit: () => void;
  onMentionClick: (mention: MessageMention) => void;
  /** Opens a PDF or a picture in the side drawer. */
  onOpenFile: (messageId: string, file: WorkAttachment) => void;
}

export interface MessageRowProps {
  message: ViewMessage;
  grouped: boolean;
  viewerId: string;
  editing: boolean;
  highlighted: boolean;
  /** The viewer may post (and so pin) here. */
  canPost: boolean;
  /** The viewer may react. Everyone can in #announcements; nobody can in an archived channel. */
  canReact: boolean;
  handlers: MessageHandlers;
}

/** One row of the log: a ChatMessage, its inline editor, or a deleted placeholder. */
export const MessageRow = memo(function MessageRow({
  message,
  grouped,
  viewerId,
  editing,
  highlighted,
  canPost,
  canReact,
  handlers,
}: MessageRowProps) {
  const { data, record, pending, deleted, own } = message;
  const { download } = useDownloadFile();

  if (editing && record) {
    return (
      <div data-message-id={data.id}>
        <MessageEditor
          initial={record.text}
          onSave={(text) => handlers.onSaveEdit(record.id, text)}
          onCancel={handlers.onCancelEdit}
        />
      </div>
    );
  }

  if (deleted) {
    const author = data.author;
    return (
      <div data-message-id={data.id} className={cx("rounded-card transition-colors duration-700", highlighted && "bg-accent-soft")}>
        <div className={cx("bb-msg", grouped && "py-0.5")}>
          {grouped || !author ? (
            <span className="w-8 flex-none" aria-hidden />
          ) : (
            <Avatar name={author.name} src={author.avatarUrl} color={author.role.color} className="bb-on-panel" />
          )}
          <div className="bb-msg__main">
            {!grouped && author && (
              <div className="bb-msg__head">
                <PersonLink person={author} colored />
                <time className="bb-msg__time" dateTime={data.createdAt} title={formatDateTime(data.createdAt)}>
                  {formatTime(data.createdAt)}
                </time>
              </div>
            )}
            <p className="m-0 flex items-center gap-1.5 text-[14px] text-text-muted italic">
              <Trash2 className="bb-ico" aria-hidden />
              {data.text}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const live = Boolean(record);
  const sound = record?.media?.kind === "sound" ? record.media.title : null;

  return (
    <div
      data-message-id={data.id}
      className={cx("scroll-mt-16 rounded-card transition-colors duration-700", highlighted && "bg-accent-soft")}
    >
      <ChatMessage
        message={data}
        grouped={grouped}
        own={own}
        currentUserId={viewerId}
        onToggleReaction={live && canReact ? handlers.onToggleReaction : undefined}
        onAddReaction={live && canReact ? handlers.onAddReaction : undefined}
        onReply={live && handlers.onReply ? handlers.onReply : undefined}
        onPin={live && canPost ? handlers.onPin : undefined}
        onCopyLink={live ? handlers.onCopyLink : undefined}
        onCreateCard={live && handlers.onCreateCard ? handlers.onCreateCard : undefined}
        onEdit={live && own ? handlers.onEdit : undefined}
        onDelete={
          pending ? () => handlers.onDiscard(pending.clientId) : live && own ? handlers.onDelete : undefined
        }
        onRetry={pending ? () => handlers.onRetry(pending.clientId) : undefined}
        onMentionClick={handlers.onMentionClick}
        onDownload={live ? (_id, file) => void download(file.id, file.name, () => api.files.url(file.id, { download: true })) : undefined}
        onOpenFile={live ? handlers.onOpenFile : undefined}
        canOpenFile={canOpenInDrawer}
        renderImage={(file, options) => <ChatImage file={file} settled={options.settled} open={options.open} />}
      />
      {sound && (
        <div className="pb-1 pl-16">
          <Button size="sm" variant="secondary" icon={Volume2} onClick={() => playSoundEffect()}>
            Play {sound.toLowerCase()}
          </Button>
        </div>
      )}
    </div>
  );
});

/** PDFs open in the side drawer; every other file type downloads. (Pictures are drawn inline and open on click.) */
function canOpenInDrawer(file: WorkAttachment): boolean {
  const kind = previewKind(file.mimeType ?? "", file.name);
  return kind === "pdf" && canPreview(kind, file.sizeBytes ?? 0);
}

interface MessageEditorProps {
  initial: string;
  onSave: (text: string) => Promise<boolean>;
  onCancel: () => void;
}

/** Edits a message in place. Enter saves, Shift+Enter adds a line, Escape cancels. */
function MessageEditor({ initial, onSave, onCancel }: MessageEditorProps) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const nextSelection = useRef<{ start: number; end: number } | null>(null);
  const applyFormat = useCallback((result: FormatResult) => {
    nextSelection.current = { start: result.selectionStart, end: result.selectionEnd };
    setValue(result.value);
    setError(null);
  }, []);
  const format = useFormatShortcuts(applyFormat);

  // After a shortcut rewrites the text, put the selection where the shortcut says.
  useLayoutEffect(() => {
    const el = ref.current;
    const wanted = nextSelection.current;
    if (!el || !wanted) return;
    nextSelection.current = null;
    el.setSelectionRange(wanted.start, wanted.end);
  }, [value]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  const save = async () => {
    if (busy) return;
    if (!value.trim()) {
      setError("Write something, or cancel and delete the message instead.");
      return;
    }
    setBusy(true);
    const ok = await onSave(value);
    setBusy(false);
    if (!ok) setError("Could not save your change. Check your connection and try again.");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    format.onKeyDown(event);
    if (event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void save();
    }
  };

  return (
    <div className="flex max-w-[640px] flex-col gap-2 py-2 pr-3 pl-16">
      <label className="bb-label" htmlFor={fieldId}>
        Edit message
      </label>
      <textarea
        id={fieldId}
        ref={ref}
        className="bb-textarea w-full resize-none"
        rows={2}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${fieldId}-hint`}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={onKeyDown}
        onPaste={format.onPaste}
      />
      {error && (
        <p className="bb-field__error m-0" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" busy={busy} busyLabel="Saving" onClick={() => void save()}>
          Save changes
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <span id={`${fieldId}-hint`} className="bb-muted text-[12px]">
          Enter to save, Escape to cancel. Ctrl+B bold, Ctrl+I italic, Ctrl+K link
        </span>
      </div>
    </div>
  );
}
