import { useState, type CSSProperties, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Check,
  CheckCheck,
  CircleAlert,
  Bookmark,
  AlarmClock,
  Mail,
  Clock,
  Columns3,
  Copy,
  Ellipsis,
  Info,
  MessageSquare,
  Pencil,
  Pin,
  Reply,
  RotateCcw,
  Share2,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { displayDayKey, formatDateTime, formatTime } from "@big-brain/shared";
import { cx } from "../../lib/cx";
import { Avatar, type AvatarPresence } from "../../display/avatar";
import { RoleBadge, RoleName } from "../../display/role-badge";
import { Button } from "../../actions/button";
import { IconButton } from "../../actions/icon-button";
import { useTouchReveal } from "./chat-message-touch";
import { MessageAttachments, type MessageAttachmentsProps } from "./chat-message-attachments";
import { MessageText, type MessageCard, type MessageMention } from "./message-text";
import { WorkMenu, useWorkMenu, type WorkMenuItem } from "./work-menu";
import type { WorkAttachment, WorkPerson } from "./types";

export type ChatMessageStatus = "sending" | "sent" | "seen" | "failed";

export interface ChatReaction {
  emoji: string;
  count: number;
  /** The signed-in person reacted with this emoji. */
  mine: boolean;
  /** Who else reacted, for the tooltip: ["Nadia Karim", "Farhan Mahmud"]. "you" is added when `mine`. */
  names?: string[];
}

export interface ChatAuthor extends WorkPerson {
  presence?: AvatarPresence;
}

export interface ChatMessageData {
  id: string;
  /** "system" is a join notice or similar event line. Default "message". */
  kind?: "message" | "system";
  author?: ChatAuthor;
  text: string;
  /** ISO timestamp (UTC). */
  createdAt: string;
  editedAt?: string | null;
  mentions?: MessageMention[];
  reactions?: ChatReaction[];
  replyCount?: number;
  lastReplyAt?: string | null;
  attachments?: WorkAttachment[];
  /** Delivery state of your own messages. */
  status?: ChatMessageStatus;
  /** "Seen by 3". */
  seenCount?: number;
  pinned?: boolean;
  /** The message this one answers, shown above the text. */
  replyTo?: { id: string; name: string; text: string; deleted: boolean } | null;
}

/** Same author, both regular messages, same Dhaka day and at most `windowMs` apart (5 minutes). */
export function shouldGroupMessages(
  prev: ChatMessageData | undefined,
  next: ChatMessageData,
  windowMs = 5 * 60_000,
): boolean {
  if (!prev || prev.kind === "system" || next.kind === "system") return false;
  if (!prev.author || prev.author.id !== next.author?.id) return false;
  if (prev.status === "failed") return false;
  const gap = Date.parse(next.createdAt) - Date.parse(prev.createdAt);
  return gap >= 0 && gap <= windowMs && displayDayKey(prev.createdAt) === displayDayKey(next.createdAt);
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export interface ChatMessageProps {
  message: ChatMessageData;
  /** A follow-on message from the same person within 5 minutes: no avatar or name. See `shouldGroupMessages`. */
  grouped?: boolean;
  /** Your own message: shows delivery state and Edit and Delete. */
  own?: boolean;
  currentUserId?: string;
  /** Show the role badge after the name. Default true. */
  showRole?: boolean;
  /** Cards named in the text, drawn as chips (see MessageText). */
  cards?: Record<string, MessageCard>;
  /** Keep the tools showing (specimens). They also show on hover and keyboard focus. */
  hovered?: boolean;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  /** Opens the emoji picker for this message. */
  onAddReaction?: (messageId: string) => void;
  /** Opens the thread. */
  onReply?: (messageId: string) => void;
  /** Link to the thread when it has its own address. */
  threadHref?: string;
  /** Replies to this message in the channel, quoting it. (`onReply` opens its thread.) */
  onReplyTo?: (messageId: string) => void;
  /** Goes to the message a reply answers. */
  onOpenReplyTo?: (messageId: string) => void;
  /** Saves or unsaves this message. Shown in the More menu when `saved` is known. */
  onToggleSaved?: (messageId: string, saved: boolean) => void;
  /** Whether the viewer saved this message. Leave undefined where saving is not offered. */
  saved?: boolean;
  /** Opens the reminder dialog for this message. Shown in the More menu. */
  onRemind?: (messageId: string) => void;
  /** Marks the channel unread from this message. Shown in the More menu. */
  onMarkUnread?: (messageId: string) => void;
  /** Sends a copy of this message to another conversation. Shown in the More menu. */
  onForward?: (messageId: string) => void;
  onPin?: (messageId: string, pinned: boolean) => void;
  onCopyLink?: (messageId: string) => void;
  /** Makes a card from this message (project channels). Shown in the More menu. */
  onCreateCard?: (messageId: string) => void;
  onEdit?: (messageId: string) => void;
  onDelete?: (messageId: string) => void;
  onRetry?: (messageId: string) => void;
  onDownload?: (messageId: string, attachment: WorkAttachment) => void;
  /** Opens an attachment in a side drawer. Pair with `canOpenFile` and `renderImage`. */
  onOpenFile?: MessageAttachmentsProps["onOpen"];
  canOpenFile?: MessageAttachmentsProps["canOpen"];
  renderImage?: MessageAttachmentsProps["renderImage"];
  /** Draws an audio attachment (a voice note) as a player. */
  renderAudio?: MessageAttachmentsProps["renderAudio"];
  onMentionClick?: (mention: MessageMention) => void;
  /** Icon for a system line. Default Info. */
  systemIcon?: LucideIcon;
  className?: string;
}

/** The quoted line above a reply. Pressing it goes to the original message. */
function ReplyQuote({ reply, onOpen }: { reply: NonNullable<ChatMessageData["replyTo"]>; onOpen?: (messageId: string) => void }) {
  return (
    <button
      type="button"
      className="my-1 flex min-h-11 w-fit max-w-full min-w-0 cursor-pointer flex-col justify-center rounded-control border-0 border-l-[3px] border-solid border-accent bg-accent-soft px-2.5 py-1 text-left font-[inherit] text-text disabled:cursor-default"
      title={reply.deleted ? undefined : "Go to this message"}
      disabled={!onOpen || reply.deleted}
      onClick={() => onOpen?.(reply.id)}
    >
      <span className="sr-only">Replying to </span>
      <span className="max-w-full truncate text-[13px] font-semibold text-accent-text">{reply.name}</span>
      <span className={cx("max-w-full truncate text-[13px] text-text-muted", reply.deleted && "italic")}>{reply.deleted ? "Message deleted" : reply.text}</span>
    </button>
  );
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
  cards,
  onReply,
  threadHref,
  onPin,
  onReplyTo,
  onOpenReplyTo,
  onForward,
  onMarkUnread,
  onRemind,
  onToggleSaved,
  saved,
  onCopyLink,
  onCreateCard,
  onEdit,
  onDelete,
  onRetry,
  onDownload,
  onOpenFile,
  canOpenFile,
  renderImage,
  renderAudio,
  onMentionClick,
  systemIcon: SystemIcon = Info,
  className,
}: ChatMessageProps) {
  const menu = useWorkMenu();
  const [toolIndex, setToolIndex] = useState(0);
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
        <div className="bb-msg__main min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2">
          <span className="bb-muted min-w-0 max-w-full text-[13px] [overflow-wrap:anywhere]">
            <MessageText text={message.text} mentions={message.mentions} currentUserId={currentUserId} cards={cards} />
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

  const moreItems: WorkMenuItem[] = [
    ...(onReplyTo ? [{ id: "reply-to", label: "Reply", icon: Reply }] : []),
    ...(onReply ? [{ id: "reply", label: "Reply in thread", icon: MessageSquare }] : []),
    ...(onAddReaction ? [{ id: "react", label: "Add reaction", icon: SmilePlus }] : []),
    ...(onForward ? [{ id: "forward", label: "Forward message", icon: Share2 }] : []),
    ...(onToggleSaved && saved !== undefined ? [{ id: "save", label: saved ? "Remove from saved" : "Save message", icon: Bookmark }] : []),
    ...(onRemind ? [{ id: "remind", label: "Remind me", icon: AlarmClock }] : []),
    ...(onMarkUnread ? [{ id: "unread", label: "Mark as unread", icon: Mail }] : []),
    ...(onPin ? [{ id: "pin", label: message.pinned ? "Unpin message" : "Pin message", icon: Pin }] : []),
    ...(onCopyLink ? [{ id: "copy", label: "Copy link", icon: Copy }] : []),
    ...(onCreateCard ? [{ id: "card", label: "Create card", icon: Columns3 }] : []),
    ...(own && onEdit ? [{ id: "edit", label: "Edit message", icon: Pencil }] : []),
    ...(own && onDelete
      ? [{ id: "delete", label: "Delete message", icon: Trash2, danger: true, separatorBefore: true }]
      : []),
  ];

  const onMore = (id: string) => {
    if (id === "reply") onReply?.(message.id);
    else if (id === "react") onAddReaction?.(message.id);
    else if (id === "reply-to") onReplyTo?.(message.id);
    else if (id === "forward") onForward?.(message.id);
    else if (id === "save") onToggleSaved?.(message.id, !saved);
    else if (id === "remind") onRemind?.(message.id);
    else if (id === "unread") onMarkUnread?.(message.id);
    else if (id === "pin") onPin?.(message.id, !message.pinned);
    else if (id === "copy") onCopyLink?.(message.id);
    else if (id === "card") onCreateCard?.(message.id);
    else if (id === "edit") onEdit?.(message.id);
    else if (id === "delete") onDelete?.(message.id);
  };

  // The toolbar is one Tab stop; arrow keys, Home and End move between its tools (roving tabindex).
  const onToolsKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-tool]"));
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    const last = buttons.length - 1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : (at + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };
  const tool = (i: number) => ({
    "data-tool": i,
    tabIndex: i === toolIndex ? 0 : -1,
    onFocus: () => setToolIndex(i),
  });

  const toolSlots = [
    onAddReaction && "react",
    onReplyTo && "reply-to",
    onReply && "reply",
    onPin && "pin",
    moreItems.length > 0 && "more",
  ].filter(Boolean);
  const showTools = settled && (onAddReaction || onReplyTo || onReply || onPin || moreItems.length > 0);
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
      // Own messages are laid out like everyone else's (left-aligned); `data-own` is only a hook.
      data-own={own || undefined}
      className={cx("bb-msg group", (hovered || menu.open || touch.open) && "is-hovered", grouped && "py-0.5", className)}
      aria-busy={sending || undefined}
      aria-label={grouped && author ? `${author.name}, ${formatTime(message.createdAt)}` : undefined}
    >
      {showTools && (
        <div
          className={cx(
            // Always in the layout (not display:none) so Tab can reach it; it shows on hover and on focus.
            "bb-msg__tools pointer-events-none flex opacity-0",
            "group-focus-within:pointer-events-auto group-focus-within:opacity-100",
            "group-hover:pointer-events-auto group-hover:opacity-100",
            "group-[.is-hovered]:pointer-events-auto group-[.is-hovered]:opacity-100",
          )}
          role="toolbar"
          aria-label="Message actions"
          onKeyDown={onToolsKeyDown}
        >
          {onAddReaction && (
            <IconButton
              {...tool(toolSlots.indexOf("react"))}
              label="Add reaction"
              icon={SmilePlus}
              size="sm"
              onClick={() => onAddReaction(message.id)}
            />
          )}
          {onReplyTo && (
            <IconButton
              {...tool(toolSlots.indexOf("reply-to"))}
              label="Reply"
              icon={Reply}
              size="sm"
              onClick={() => onReplyTo(message.id)}
            />
          )}
          {onReply && (
            <IconButton
              {...tool(toolSlots.indexOf("reply"))}
              label="Reply in thread"
              icon={MessageSquare}
              size="sm"
              onClick={() => onReply(message.id)}
            />
          )}
          {onPin && (
            <IconButton
              {...tool(toolSlots.indexOf("pin"))}
              label={message.pinned ? "Unpin message" : "Pin message"}
              icon={Pin}
              size="sm"
              pressed={Boolean(message.pinned)}
              onClick={() => onPin(message.id, !message.pinned)}
            />
          )}
          {moreItems.length > 0 && (
            <span className="relative inline-flex">
              <IconButton
                {...tool(toolSlots.indexOf("more"))}
                ref={menu.anchorRef}
                label="More actions"
                icon={Ellipsis}
                size="sm"
                aria-haspopup="menu"
                aria-expanded={menu.open}
                onClick={() => menu.setOpen(!menu.open)}
              />
              <WorkMenu
                label="Message actions"
                items={moreItems}
                open={menu.open}
                onClose={menu.close}
                onSelect={onMore}
                anchorRef={menu.anchorRef}
              />
            </span>
          )}
        </div>
      )}

      {grouped ? (
        <span className="flex w-8 flex-none justify-end pt-0.5" aria-hidden>
          {/* The 32 px gutter has no room for the zone: the group's first line shows it, and the title carries it. */}
          <span
            className="bb-msg__time text-[11px] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 group-[.is-hovered]:opacity-100"
            title={formatDateTime(message.createdAt)}
          >
            {formatTime(message.createdAt, { zone: false })}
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

        {message.replyTo && <ReplyQuote reply={message.replyTo} onOpen={onOpenReplyTo} />}

        <div className={cx("bb-msg__body break-words whitespace-pre-wrap", sending && "opacity-70")}>
          <MessageText
            text={message.text}
            mentions={message.mentions}
            currentUserId={currentUserId}
            onMentionClick={onMentionClick}
            cards={cards}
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

        <MessageAttachments
          attachments={attachments}
          messageId={message.id}
          settled={settled}
          onDownload={onDownload}
          onOpen={onOpenFile}
          canOpen={canOpenFile}
          renderImage={renderImage}
          renderAudio={renderAudio}
        />

        {settled && reactions.length > 0 && (
          <div className="bb-reactions flex-wrap">
            {reactions.map((r) => {
              const people = [...(r.names ?? []), ...(r.mine ? ["you"] : [])];
              const who = people.length > 0 ? joinNames(people) : undefined;
              return (
                <button
                  key={r.emoji}
                  type="button"
                  className={cx("bb-reaction", r.mine && "is-mine")}
                  aria-pressed={r.mine}
                  aria-label={`${r.emoji} ${r.count} ${r.count === 1 ? "reaction" : "reactions"}${r.mine ? ", including yours" : ""}`}
                  title={who ? `${who} reacted with ${r.emoji}` : undefined}
                  disabled={!onToggleReaction}
                  onClick={() => onToggleReaction?.(message.id, r.emoji)}
                >
                  <span aria-hidden>{r.emoji}</span>
                  <span aria-hidden>{r.count}</span>
                </button>
              );
            })}
            {onAddReaction && (
              <button
                type="button"
                className="bb-reaction"
                aria-label="Add reaction"
                title="Add reaction"
                onClick={() => onAddReaction(message.id)}
              >
                <SmilePlus className="bb-ico" aria-hidden />
              </button>
            )}
          </div>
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
