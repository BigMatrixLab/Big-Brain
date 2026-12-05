import { useState, type KeyboardEvent } from "react";
import { Columns3, Copy, Ellipsis, Pencil, Pin, Reply, SmilePlus, Trash2 } from "lucide-react";
import { cx } from "../../lib/cx";
import { IconButton } from "../../actions/icon-button";
import { WorkMenu, type useWorkMenu, type WorkMenuItem } from "./work-menu";

export interface ChatMessageToolsProps {
  messageId: string;
  pinned: boolean;
  own: boolean;
  /** Open state of the "More actions" menu; the message keeps it so it can stay highlighted while the menu is open. */
  menu: ReturnType<typeof useWorkMenu>;
  onAddReaction?: (messageId: string) => void;
  onReply?: (messageId: string) => void;
  onPin?: (messageId: string, pinned: boolean) => void;
  onCopyLink?: (messageId: string) => void;
  onCreateCard?: (messageId: string) => void;
  onEdit?: (messageId: string) => void;
  onDelete?: (messageId: string) => void;
}

/** True when a message has any action to show. */
export function hasMessageTools(p: Pick<ChatMessageToolsProps, "onAddReaction" | "onReply" | "onPin" | "onCopyLink" | "onCreateCard" | "onEdit" | "onDelete" | "own">): boolean {
  return Boolean(
    p.onAddReaction || p.onReply || p.onPin || p.onCopyLink || p.onCreateCard || (p.own && (p.onEdit || p.onDelete)),
  );
}

/**
 * The action toolbar: a floating glass capsule that shows on hover, on keyboard focus and after a tap
 * (the message adds `is-hovered` for the last two).
 * It is one Tab stop; arrow keys, Home and End move between its tools (roving tabindex).
 * "More actions" opens the same actions as a menu, so nothing needs a hover.
 */
export function ChatMessageTools({
  messageId,
  pinned,
  own,
  menu,
  onAddReaction,
  onReply,
  onPin,
  onCopyLink,
  onCreateCard,
  onEdit,
  onDelete,
}: ChatMessageToolsProps) {
  const [toolIndex, setToolIndex] = useState(0);

  const moreItems: WorkMenuItem[] = [
    ...(onReply ? [{ id: "reply", label: "Reply in thread", icon: Reply }] : []),
    ...(onAddReaction ? [{ id: "react", label: "Add reaction", icon: SmilePlus }] : []),
    ...(onPin ? [{ id: "pin", label: pinned ? "Unpin message" : "Pin message", icon: Pin }] : []),
    ...(onCopyLink ? [{ id: "copy", label: "Copy link", icon: Copy }] : []),
    ...(onCreateCard ? [{ id: "card", label: "Create card", icon: Columns3 }] : []),
    ...(own && onEdit ? [{ id: "edit", label: "Edit message", icon: Pencil }] : []),
    ...(own && onDelete
      ? [{ id: "delete", label: "Delete message", icon: Trash2, danger: true, separatorBefore: true }]
      : []),
  ];

  const onMore = (id: string) => {
    if (id === "reply") onReply?.(messageId);
    else if (id === "react") onAddReaction?.(messageId);
    else if (id === "pin") onPin?.(messageId, !pinned);
    else if (id === "copy") onCopyLink?.(messageId);
    else if (id === "card") onCreateCard?.(messageId);
    else if (id === "edit") onEdit?.(messageId);
    else if (id === "delete") onDelete?.(messageId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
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

  const toolSlots = [onAddReaction && "react", onReply && "reply", onPin && "pin", moreItems.length > 0 && "more"].filter(
    Boolean,
  );

  return (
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
      onKeyDown={onKeyDown}
    >
      {onAddReaction && (
        <IconButton
          {...tool(toolSlots.indexOf("react"))}
          label="Add reaction"
          icon={SmilePlus}
          size="sm"
          onClick={() => onAddReaction(messageId)}
        />
      )}
      {onReply && (
        <IconButton
          {...tool(toolSlots.indexOf("reply"))}
          label="Reply in thread"
          icon={Reply}
          size="sm"
          onClick={() => onReply(messageId)}
        />
      )}
      {onPin && (
        <IconButton
          {...tool(toolSlots.indexOf("pin"))}
          label={pinned ? "Unpin message" : "Pin message"}
          icon={Pin}
          size="sm"
          pressed={pinned}
          onClick={() => onPin(messageId, !pinned)}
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
  );
}
