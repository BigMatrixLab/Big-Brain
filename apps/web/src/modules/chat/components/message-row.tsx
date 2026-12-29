"use client";

import { memo } from "react";
import { History, Reply, Trash2, Volume2 } from "lucide-react";
import { formatDateTime, formatTime } from "@big-brain/shared";
import { Avatar, Button, ChatMessage, cx, type MessageMention, type WorkAttachment } from "@big-brain/ui";
import type { ViewMessage } from "../lib/chat-view";
import { api } from "@/shared/api/client";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { canPreview, previewKind } from "@/shared/files/preview-kinds";
import { ChatImage } from "./chat-image";
import { MessageClip } from "./message-clip";
import { ChatAudio } from "./chat-audio";
import { MessageGif } from "./message-gif";
import { MessagePoll } from "./message-poll";
import { SecretBadge } from "./secret-badge";
import { UrgentBadge } from "./urgent-badge";
import { MessageEditor } from "./message-editor";
import { useCardLinks } from "./use-card-links";
import { LinkPreviewCard } from "./link-preview-card";
import { useLinkPreview } from "./use-link-preview";
import { useChatGroups } from "./use-chat-groups";
import { useSwipeReply } from "../lib/use-swipe-reply";
import { playSoundEffect } from "../lib/sound";
import { PersonLink } from "@/shared/people/person-link";

export interface MessageHandlers {
  onToggleReaction: (messageId: string, emoji: string) => void;
  /** Your picks on a poll (option positions); empty takes your vote back. */
  onVotePoll: (messageId: string, options: number[]) => void;
  /** The poll's author ends it early. */
  onClosePoll: (messageId: string) => void;
  onAddReaction: (messageId: string) => void;
  onReply?: (messageId: string) => void;
  /** Answer the message in the channel, quoting it. Channel log only. (`onReply` opens the thread.) */
  onReplyTo?: (messageId: string) => void;
  /** Go to the message a reply answers. */
  onOpenReplyTo?: (messageId: string) => void;
  /** Forward the message to another conversation. Not offered for secret messages. */
  onForward?: (messageId: string) => void;
  /** Mark the channel unread from this message. Channel messages only, not thread replies. */
  onMarkUnread?: (messageId: string) => void;
  /** Opens the reminder dialog. */
  onRemind?: (messageId: string) => void;
  /** Save or unsave the message for the viewer. */
  onToggleSaved?: (messageId: string, saved: boolean) => void;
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
  /** Whether the viewer saved this message. Undefined where saving is not offered (thread pane). */
  saved?: boolean;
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
  saved,
  handlers,
}: MessageRowProps) {
  const { data, record, pending, deleted, own } = message;
  const { download } = useDownloadFile();
  const cards = useCardLinks(deleted ? "" : data.text);
  const linkPreview = useLinkPreview(deleted || pending ? "" : data.text);
  const userGroups = useChatGroups();
  const { onReplyTo } = handlers;
  const canReplyTo = canPost && Boolean(record) && !deleted && !editing && record?.kind !== "system" && Boolean(onReplyTo);
  const swipe = useSwipeReply(canReplyTo ? () => onReplyTo?.(data.id) : undefined);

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

  // A group's @handle is tinted like a person's mention. Group mentions are never shown as "(you)".
  const groupMentions = userGroups
    .filter((group) => new RegExp(`(^|[^\\p{L}\\p{N}_])@${group.handle}(?![\\p{L}\\p{N}_])`, "iu").test(data.text))
    .map((group) => ({ id: `group:${group.id}`, handle: group.handle, name: group.name }));
  const shown = groupMentions.length ? { ...data, mentions: [...(data.mentions ?? []), ...groupMentions] } : data;
  const live = Boolean(record);
  const sound = record?.media?.kind === "sound" ? record.media.title : null;
  const clip = record?.media?.kind === "clip" && record.media.clipId ? record.media : null;
  const poll = record?.media?.kind === "poll" && record.media.poll ? record.media.poll : null;
  const gif = record?.media?.kind === "gif" && record.media.url ? record.media : null;

  return (
    <div
      data-message-id={data.id}
      ref={swipe.ref}
      {...swipe.handlers}
      className={cx("group/row relative scroll-mt-16 rounded-card transition-colors duration-700", highlighted && "bg-accent-soft", canReplyTo && "[touch-action:pan-y_pinch-zoom]")}
    >
      {canReplyTo && (
        // Waits past the right edge and comes in as the row is swiped left; it fills in when letting go would reply.
        <span
          className="absolute top-1/2 left-full ml-3 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-hover text-text-muted group-data-[swipe]/row:grid group-data-[swipe=armed]/row:bg-accent group-data-[swipe=armed]/row:text-on-accent"
          aria-hidden
        >
          <Reply className="bb-ico" />
        </span>
      )}
      <ChatMessage
        message={shown}
        grouped={grouped}
        own={own}
        currentUserId={viewerId}
        cards={cards}
        systemIcon={record?.systemEvent === "activity" ? History : undefined}
        onToggleReaction={live && canReact ? handlers.onToggleReaction : undefined}
        onAddReaction={live && canReact ? handlers.onAddReaction : undefined}
        onReply={live && handlers.onReply ? handlers.onReply : undefined}
        onReplyTo={canReplyTo ? onReplyTo : undefined}
        onOpenReplyTo={handlers.onOpenReplyTo}
        onForward={live && !record?.secretTo && !record?.deletedAt ? handlers.onForward : undefined}
        saved={saved}
        onToggleSaved={live && !record?.deletedAt && !pending ? handlers.onToggleSaved : undefined}
        onRemind={live && !record?.deletedAt && !pending ? handlers.onRemind : undefined}
        onMarkUnread={live && !record?.deletedAt && (!record?.threadRootId || record?.alsoInChannel) ? handlers.onMarkUnread : undefined}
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
        renderAudio={(file, options) => <ChatAudio file={file} settled={options.settled} />}
      />
      {linkPreview && <LinkPreviewCard preview={linkPreview} />}
      {record?.urgent || pending?.urgent ? <UrgentBadge /> : null}
      {record?.secretTo || pending?.secretTo ? <SecretBadge own={own} others={Math.max(0, (record?.secretTo ?? pending?.secretTo ?? []).filter((id) => id !== viewerId).length)} /> : null}
      {poll && (
        <MessagePoll
          poll={poll}
          own={own}
          settled={live}
          onVote={(options) => handlers.onVotePoll(data.id, options)}
          onClose={() => handlers.onClosePoll(data.id)}
        />
      )}
      {gif?.url && <MessageGif url={gif.url} title={gif.title} width={gif.width} height={gif.height} />}
      {clip?.clipId && <MessageClip messageId={data.id} clipId={clip.clipId} title={clip.title} durationMs={clip.durationMs ?? 0} />}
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
