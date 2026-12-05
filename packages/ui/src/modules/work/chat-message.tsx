import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Check,
  CheckCheck,
  CircleAlert,
  Clock,
  Columns3,
  Copy,
  Download,
  Ellipsis,
  FileImage,
  FileSpreadsheet,
  FileText,
  Info,
  MessageSquare,
  Pencil,
  Pin,
  Reply,
  RotateCcw,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { displayDayKey, formatDate, formatDateTime, formatTime } from "@big-brain/shared";
import { cx } from "../../lib/cx";
import { Avatar, type AvatarPresence } from "../../display/avatar";
import { RoleBadge, RoleName } from "../../display/role-badge";
import { Button } from "../../actions/button";
import { IconButton } from "../../actions/icon-button";
import { formatFileSize } from "../../controls/file-drop";
import { MessageText, type MessageMention } from "./message-text";
import { WorkMenu, useWorkMenu, type WorkMenuItem } from "./work-menu";
import type { WorkAttachment, WorkPerson } from "./types";

type DateInput = Date | string | number;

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

function fileLook(file: WorkAttachment): { icon: LucideIcon; tone: string; type: string } {
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toUpperCase() : "";
  const mime = file.mimeType ?? "";
  if (/sheet|excel|csv/.test(mime) || ["CSV", "XLS", "XLSX", "ODS"].includes(ext))
    return { icon: FileSpreadsheet, tone: "var(--success)", type: ext || "Sheet" };
  if (mime.startsWith("image/") || ["PNG", "JPG", "JPEG", "GIF", "WEBP", "SVG"].includes(ext))
    return { icon: FileImage, tone: "var(--attention)", type: ext || "Image" };
  return { icon: FileText, tone: "var(--accent)", type: ext || "File" };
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

  const moreItems: WorkMenuItem[] = [
    ...(onReply ? [{ id: "reply", label: "Reply in thread", icon: Reply }] : []),
    ...(onAddReaction ? [{ id: "react", label: "Add reaction", icon: SmilePlus }] : []),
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
    onReply && "reply",
    onPin && "pin",
    moreItems.length > 0 && "more",
  ].filter(Boolean);
  const showTools = settled && (onAddReaction || onReply || onPin || moreItems.length > 0);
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
          {onReply && (
            <IconButton
              {...tool(toolSlots.indexOf("reply"))}
              label="Reply in thread"
              icon={Reply}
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

        <div className={cx("bb-msg__body break-words whitespace-pre-wrap", sending && "opacity-70")}>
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

        {attachments.map((file) => {
          const look = fileLook(file);
          const FileIcon = look.icon;
          return (
            <div key={file.id} className="bb-msg__file max-w-full">
              <span
                className="bb-icon-tile bb-icon-tile--sm"
                style={{ "--tone": look.tone } as CSSProperties}
                aria-hidden
              >
                <FileIcon className="bb-ico" aria-hidden />
              </span>
              <span className="min-w-0 break-all">
                {onDownload && settled ? (
                  <button type="button" className="bb-link break-all text-left" onClick={() => (onOpenAttachment ?? onDownload)(message.id, file)}>
                    {file.name}
                  </button>
                ) : (
                  file.name
                )}
                <br />
                <small>
                  {[file.sizeBytes !== undefined ? formatFileSize(file.sizeBytes) : null, look.type]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              {onDownload && settled && (
                <IconButton
                  label={`Download ${file.name}`}
                  tooltip="Download"
                  icon={Download}
                  size="sm"
                  onClick={() => onDownload(message.id, file)}
                />
              )}
            </div>
          );
        })}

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

export interface ChatDayDividerProps {
  /** Any time on the day. Shows "Today", "Yesterday" or "Thu 20 Nov 2026". */
  date: DateInput;
  now?: DateInput;
  className?: string;
}

/** Day line between messages. */
export function ChatDayDivider({ date, now = Date.now(), className }: ChatDayDividerProps) {
  const day = displayDayKey(date);
  const today = displayDayKey(now);
  const yesterday = displayDayKey(new Date(now).getTime() - 86_400_000);
  const label = day === today ? "Today" : day === yesterday ? "Yesterday" : formatDate(date);
  return (
    <div className={cx("bb-daydivider", className)}>
      <span className="bb-label">{label}</span>
    </div>
  );
}

export interface TypingIndicatorProps {
  /** First names of the people typing now. Empty renders the quiet live region only. */
  names: string[];
  className?: string;
}

/** "Nadia is typing", "Nadia and Farhan are typing", "Several people are typing". */
export function typingText(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
  return "Several people are typing";
}

export function TypingIndicator({ names, className }: TypingIndicatorProps) {
  const text = typingText(names);
  return (
    <div className={cx("bb-typing min-h-5", className)} aria-live="polite">
      {text && (
        <>
          <i aria-hidden />
          <i aria-hidden />
          <i aria-hidden />
          {text}
        </>
      )}
    </div>
  );
}

export interface ClutterLineProps {
  /** "4 join and bot messages hidden". */
  label: ReactNode;
  expanded?: boolean;
  onToggle: () => void;
  className?: string;
}

/** The one line that stands in for hidden join notices and bot posts when Clear clutter is on. */
export function ClutterLine({ label, expanded = false, onToggle, className }: ClutterLineProps) {
  return (
    <div className={cx("bb-hidden-line", className)}>
      {label}
      <button type="button" aria-expanded={expanded} onClick={onToggle}>
        {expanded ? "Hide" : "Show"}
      </button>
    </div>
  );
}

export interface ChatLogProps {
  /** "Messages in #lab-general". */
  label: string;
  children: ReactNode;
  className?: string;
}

/** The message list: a `log` region, so new messages are announced politely. */
export function ChatLog({ label, children, className }: ChatLogProps) {
  return (
    <div role="log" aria-label={label} aria-live="polite" className={cx("flex min-w-0 flex-col gap-1", className)}>
      {children}
    </div>
  );
}

/**
 * Touch screens have no hover, so a tap on a message shows its tools (React,
 * Reply, Pin, More) until the next tap elsewhere. Taps on links and buttons
 * inside the message keep doing their own thing.
 */
function useTouchReveal() {
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    if ((event.target as Element).closest("a, button, input, textarea, select, [role=menu]")) return;
    setOpen((current) => !current);
  };

  return { ref, open, onPointerUp };
}
