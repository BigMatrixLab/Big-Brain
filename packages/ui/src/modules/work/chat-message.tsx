import type { CSSProperties } from "react";
import { Check, CheckCheck, CircleAlert, Clock, Info, MessageSquare, Pin, RotateCcw, type LucideIcon } from "lucide-react";
import { formatDateTime, formatTime } from "@big-brain/shared";
import { cx } from "../../lib/cx";
import { Avatar } from "../../display/avatar";
import { RoleBadge, RoleName } from "../../display/role-badge";
import { Button } from "../../actions/button";
import { MessageText, type MessageMention } from "./message-text";
import { useWorkMenu } from "./work-menu";
import { ChatMessageFile } from "./chat-message-file";
import { ChatReactions } from "./chat-message-reactions";
import { ChatMessageTools, hasMessageTools } from "./chat-message-tools";
import type { ChatMessageData } from "./chat-message-types";
import { useTouchReveal } from "./use-touch-reveal";
import type { WorkAttachment } from "./types";

// The message's pieces live in their own files; this one keeps the public exports in one place.
export {
  shouldGroupMessages,
  type ChatAuthor,
  type ChatMessageData,
  type ChatMessageStatus,
  type ChatReaction,
} from "./chat-message-types";
export {
  ChatDayDivider,
  ChatLog,
  ClutterLine,
  TypingIndicator,
  typingText,
  type ChatDayDividerProps,
  type ChatLogProps,
  type ClutterLineProps,
  type TypingIndicatorProps,
} from "./chat-message-parts";

export interface ChatMessageProps {
  message: ChatMessageData;
  /** A follow-on message from the same person within 5 minutes: no avatar or name. See `shouldGroupMessages`. */
  grouped?: boolean;
  /** Your own message: shows delivery state and Edit and Delete. */
  own?: boolean;
  currentUserId?: string;
  /** Show the role badge after the name. Default true. */
  showRole?: boolean;
  /** Keep the tools showing (specimens). They also show on hover and keyboard focus. */
  hovered?: boolean;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  /** Opens the emoji picker for this message. */
  onAddReaction?: (messageId: string) => void;
  /** Opens the thread. */
  onReply?: (messageId: string) => void;
  /** Link to the thread when it has its own address. */
  threadHref?: string;
  onPin?: (messageId: string, pinned: boolean) => void;
  onCopyLink?: (messageId: string) => void;
  /** Makes a card from this message (project channels). Shown in the More menu. */
  onCreateCard?: (messageId: string) => void;
  onEdit?: (messageId: string) => void;
  onDelete?: (messageId: string) => void;
  onRetry?: (messageId: string) => void;
  onDownload?: (messageId: string, attachment: WorkAttachment) => void;
  /** Clicking the file name. Defaults to `onDownload`; the icon always downloads. */
  onOpenAttachment?: (messageId: string, attachment: WorkAttachment) => void;
  onMentionClick?: (mention: MessageMention) => void;
  /** Icon for a system line. Default Info. */
  systemIcon?: LucideIcon;
  className?: string;
}

/** One message in a channel or DM. Spec: design/components/standard/ChatMessage. */
export function ChatMessage({
  message,
  grouped = false,
  own = false,
  currentUserId,
  showRole = true,
  hovered,
  onToggleReaction,
  onAddReaction,
  onReply,
  threadHref,
  onPin,
  onCopyLink,
  onCreateCard,
  onEdit,
  onDelete,
  onRetry,
  onDownload,
  onOpenAttachment,
  onMentionClick,
  systemIcon: SystemIcon = Info,
  className,
}: ChatMessageProps) {
  const menu = useWorkMenu();
  const touch = useTouchReveal();
  const time = (
    <time className="bb-msg__time" dateTime={message.createdAt} title={formatDateTime(message.createdAt)}>
      {formatTime(message.createdAt)}
    </time>
  );

  if (message.kind === "system") {
    return (
      <div className={cx("bb-msg py-1", className)}>
        <span className="flex w-8 flex-none justify-center">
          <span
            className="bb-icon-tile bb-icon-tile--sm"
            style={{ "--tone": "var(--text-muted)" } as CSSProperties}
            aria-hidden
          >
            <SystemIcon className="bb-ico" aria-hidden />
          </span>
        </span>
        <div className="bb-msg__main flex-row flex-wrap items-baseline gap-x-2">
          <span className="bb-muted text-[13px]">
            <MessageText text={message.text} mentions={message.mentions} currentUserId={currentUserId} />
          </span>
          {time}
        </div>
      </div>
    );
  }

  const author = message.author;
  const status = own ? message.status : undefined;
  const failed = status === "failed";
  const sending = status === "sending";
  const settled = !failed && !sending;
  const reactions = message.reactions ?? [];
  const attachments = message.attachments ?? [];
  const replies = message.replyCount ?? 0;

  const statusNode = status && (
    <span className={cx("bb-msg__status", failed && "is-failed")} role={failed ? "alert" : undefined}>
      {status === "sending" && <Clock className="bb-ico" aria-hidden />}
      {status === "sent" && <Check className="bb-ico" aria-hidden />}
      {status === "seen" && <CheckCheck className="bb-ico" aria-hidden />}
      {failed && <CircleAlert className="bb-ico" aria-hidden />}
      {status === "sending" && "Sending"}
      {status === "sent" && "Sent"}
      {status === "seen" && (message.seenCount ? `Seen by ${message.seenCount}` : "Seen")}
      {failed && "Not sent"}
    </span>
  );

  const showTools = settled && hasMessageTools({ own, onAddReaction, onReply, onPin, onCopyLink, onCreateCard, onEdit, onDelete });
  const threadText = replies > 0 && (
    <>
      <MessageSquare className="bb-ico" aria-hidden />
      {replies} {replies === 1 ? "reply" : "replies"}
      {message.lastReplyAt ? ` · last ${formatTime(message.lastReplyAt)}` : ""}
    </>
  );

  return (
    <article
      ref={touch.ref}
      onPointerUp={touch.onPointerUp}
      className={cx("bb-msg group", (hovered || menu.open || touch.open) && "is-hovered", grouped && "py-0.5", className)}
      aria-busy={sending || undefined}
      aria-label={grouped && author ? `${author.name}, ${formatTime(message.createdAt)}` : undefined}
    >
      {showTools && (
        <ChatMessageTools
          messageId={message.id}
          pinned={Boolean(message.pinned)}
          own={own}
          menu={menu}
          onAddReaction={onAddReaction}
          onReply={onReply}
          onPin={onPin}
          onCopyLink={onCopyLink}
          onCreateCard={onCreateCard}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      )}

      {grouped ? (
        <span className="flex w-8 flex-none justify-end pt-0.5" aria-hidden>
          <span className="bb-msg__time text-[11px] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 group-[.is-hovered]:opacity-100">
            {formatTime(message.createdAt)}
          </span>
        </span>
      ) : (
        author && (
          <Avatar
            name={author.name}
            color={author.role.color}
            src={author.avatarUrl}
            presence={author.presence}
            className="bb-on-panel"
          />
        )
      )}

      <div className="bb-msg__main">
        {!grouped && author && (
          <div className="bb-msg__head">
            <RoleName name={author.name} color={author.role.color} />
            {showRole && <RoleBadge role={author.role} />}
            {time}
            {message.pinned && (
              <span className="bb-msg__status">
                <Pin className="bb-ico" aria-hidden />
                Pinned
              </span>
            )}
            {statusNode}
          </div>
        )}

        <div className={cx("bb-msg__body break-words whitespace-break-spaces", sending && "opacity-70")}>
          <MessageText
            text={message.text}
            mentions={message.mentions}
            currentUserId={currentUserId}
            onMentionClick={onMentionClick}
          />
          {message.editedAt && (
            <span
              className="bb-msg__time ml-1.5 whitespace-nowrap"
              title={`Edited ${formatDateTime(message.editedAt)}`}
            >
              (edited)
            </span>
          )}
        </div>

        {grouped && (failed || sending) && statusNode}

        {attachments.map((file) => (
          <ChatMessageFile
            key={file.id}
            messageId={message.id}
            file={file}
            settled={settled}
            onDownload={onDownload}
            onOpenAttachment={onOpenAttachment}
          />
        ))}

        {settled && reactions.length > 0 && (
          <ChatReactions
            messageId={message.id}
            reactions={reactions}
            onToggleReaction={onToggleReaction}
            onAddReaction={onAddReaction}
          />
        )}

        {settled &&
          replies > 0 &&
          (threadHref ? (
            <a className="bb-msg__thread self-start" href={threadHref}>
              {threadText}
            </a>
          ) : (
            <button
              type="button"
              className="bb-msg__thread cursor-pointer self-start border-0 bg-transparent p-0 font-[inherit]"
              onClick={() => onReply?.(message.id)}
              disabled={!onReply}
            >
              {threadText}
            </button>
          ))}

        {failed && (
          <div className="flex gap-1.5">
            {onRetry && (
              <Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => onRetry(message.id)}>
                Retry
              </Button>
            )}
            {onDelete && (
              <Button variant="ghost" size="sm" onClick={() => onDelete(message.id)}>
                Delete
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
