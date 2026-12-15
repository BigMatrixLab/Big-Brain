"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Ellipsis, FolderInput, Hash, Pencil, Plus, Trash2, Volume2 } from "lucide-react";
import type { ChannelSummary, ChatCategory, VoiceChannel } from "@big-brain/types";
import { IconButton, Menu, cx, type MenuEntry } from "@big-brain/ui";
import { RoomPresence } from "@/modules/voice/components/room-presence";
import { VoiceChannelRow } from "@/modules/voice/components/voice-channel-section";
import { isChatDrag, readDrag, writeDrag, type CategoryBlock, type ChatDragItem } from "../lib/categories";
import { ChannelRow } from "./channel-row";

/** What an Admin can do from the sidebar. Members get `manage: false` and none of the controls. */
export interface CategoryActions {
  manage: boolean;
  /** Voice is set up, so voice channels can be added. */
  canAddVoice: boolean;
  categories: ChatCategory[];
  drop: (item: ChatDragItem, categoryId: string, before: ChatDragItem | null) => void;
  moveTo: (item: ChatDragItem, categoryId: string) => void;
  nudge: (item: ChatDragItem, categoryId: string, delta: -1 | 1) => void;
  rename: (category: ChatCategory) => void;
  remove: (category: ChatCategory) => void;
  newText: (categoryId: string) => void;
  newVoice: (categoryId: string) => void;
  /** Archive, restore and delete, for the people who may. */
  rowMenu?: (item: ChatDragItem) => MenuEntry[];
}

/** Drag props for a row or a head: what it carries (Admins only), and what may be dropped on it. */
function useDrop(enabled: boolean, onDrop: (item: ChatDragItem) => void) {
  const [over, setOver] = useState(false);
  if (!enabled) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!isChatDrag(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        const item = readDrag(e.dataTransfer);
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        onDrop(item);
      },
    },
  };
}

function dragProps(enabled: boolean, item: ChatDragItem) {
  return enabled ? { draggable: true, onDragStart: (e: DragEvent) => writeDrag(e.dataTransfer, item) } : {};
}

export interface CategorySectionProps {
  block: CategoryBlock;
  first: boolean;
  last: boolean;
  collapsed: boolean;
  onToggle: () => void;
  activeId: string | null;
  activeVoiceId: string | null;
  /** The voice channel the viewer is connected to. */
  connectedRoomId: string | null;
  liveCount: (channel: VoiceChannel) => number | null;
  actions: CategoryActions;
}

/**
 * One category: a head that collapses it (and, for Admins, adds channels and opens its menu), then its text
 * channels and its voice channels. Collapsed, it still shows the open channel, unread ones and the voice
 * channel you are in, as Discord does.
 */
export function CategorySection({ block, first, last, collapsed, onToggle, activeId, activeVoiceId, connectedRoomId, liveCount, actions }: CategorySectionProps) {
  const { category } = block;
  const manage = actions.manage;
  const self: ChatDragItem = { type: "category", id: category.id };
  const head = useDrop(manage, (item) => actions.drop(item, category.id, item.type === "category" ? self : null));
  const text = collapsed ? block.text.filter((c) => c.id === activeId || c.mentioned || (c.unreadCount > 0 && !c.muted)) : block.text;
  const voice = collapsed ? block.voice.filter((c) => c.id === activeVoiceId || c.id === connectedRoomId) : block.voice;
  const headingId = `chat-cat-${category.id}`;

  const addItems: MenuEntry[] = [
    { id: "text", label: "Text channel", icon: Hash, onSelect: () => actions.newText(category.id) },
    ...(actions.canAddVoice ? [{ id: "voice", label: "Meeting room", icon: Volume2, onSelect: () => actions.newVoice(category.id) }] : []),
  ];
  const custom = category.kind === "custom";
  const menuItems: MenuEntry[] = [
    ...(custom ? [{ id: "rename", label: "Rename", icon: Pencil, onSelect: () => actions.rename(category) }] : []),
    { id: "up", label: "Move up", icon: ArrowUp, disabled: first, onSelect: () => actions.nudge(self, category.id, -1) },
    { id: "down", label: "Move down", icon: ArrowDown, disabled: last, onSelect: () => actions.nudge(self, category.id, 1) },
    ...(custom ? ([{ id: "sep", kind: "separator" }, { id: "delete", label: "Delete category", icon: Trash2, danger: true, onSelect: () => actions.remove(category) }] as MenuEntry[]) : []),
  ];

  return (
    <section aria-labelledby={headingId} className="bb-chatcat">
      <div className={cx("bb-chatcat__head", head.over && "is-over")} {...dragProps(manage, self)} {...head.props}>
        <h3 id={headingId} className="bb-sidebar__group bb-label m-0 min-w-0 flex-1">
          <button type="button" className="bb-chatcat__toggle" aria-expanded={!collapsed} onClick={onToggle}>
            <span className="min-w-0 truncate">{category.name}</span>
            <ChevronDown className={cx("bb-ico bb-chatcat__chev", collapsed && "is-collapsed")} aria-hidden />
          </button>
        </h3>
        {manage ? (
          <span className="bb-chatcat__tools">
            <Menu label={`Add a channel to ${category.name}`} align="end" items={addItems} trigger={<IconButton label={`Add a channel to ${category.name}`} tooltip="Add a channel" icon={Plus} size="sm" />} />
            <Menu label={`${category.name} category`} align="end" items={menuItems} trigger={<IconButton label={`More for ${category.name}`} tooltip="More" icon={Ellipsis} size="sm" />} />
          </span>
        ) : null}
      </div>
      {text.length > 0 || voice.length > 0 ? (
        <ul className="bb-chatcat__list m-0 flex list-none flex-col gap-0.5 p-0">
          {text.map((channel, i) => (
            <Row
              key={channel.id}
              item={{ type: "text", id: channel.id }}
              label={channel.name}
              categoryId={category.id}
              first={i === 0}
              last={i === text.length - 1}
              actions={actions}
            >
              <ChannelRow channel={channel} active={channel.id === activeId} />
            </Row>
          ))}
          {voice.map((channel, i) => (
            <Row
              key={channel.id}
              item={{ type: "voice", id: channel.id }}
              label={channel.name}
              categoryId={category.id}
              first={i === 0}
              last={i === voice.length - 1}
              actions={actions}
            >
              <VoiceChannelRow channel={channel} active={channel.id === activeVoiceId} inside={channel.id === connectedRoomId} liveCount={liveCount(channel)} />
              <RoomPresence conversationId={channel.id} summary={channel.summary} />
            </Row>
          ))}
        </ul>
      ) : manage && !collapsed ? (
        <p className="bb-chatcat__empty" {...head.props}>
          {category.kind === "voice" ? "No meeting rooms yet. Use + to add one." : "Drag channels here, or use a channel's menu."}
        </p>
      ) : null}
    </section>
  );
}

function Row({ item, label, categoryId, first, last, actions, children }: { item: ChatDragItem; label: string; categoryId: string; first: boolean; last: boolean; actions: CategoryActions; children: ReactNode }) {
  const manage = actions.manage;
  const drop = useDrop(manage, (dragged) => actions.drop(dragged, categoryId, item));
  const moveItems: MenuEntry[] = manage
    ? [
        { id: "move-group", kind: "group", label: "Move to" },
        ...actions.categories.filter((c) => c.id !== categoryId).map((c) => ({ id: `to-${c.id}`, label: c.name, icon: FolderInput, onSelect: () => actions.moveTo(item, c.id) })),
        { id: "sep", kind: "separator" },
        { id: "up", label: "Move up", icon: ArrowUp, disabled: first, onSelect: () => actions.nudge(item, categoryId, -1) },
        { id: "down", label: "Move down", icon: ArrowDown, disabled: last, onSelect: () => actions.nudge(item, categoryId, 1) },
        ...((): MenuEntry[] => {
          const more = actions.rowMenu?.(item) ?? [];
          return more.length ? [{ id: "sep-manage", kind: "separator" }, ...more] : [];
        })(),
      ]
    : [];
  return (
    <li className={cx("bb-chatrow", drop.over && "is-over")} {...dragProps(manage, item)} {...drop.props}>
      {children}
      {manage ? (
        <span className="bb-chatrow__more">
          <Menu
            label={`Options for ${label}`}
            align="end"
            items={moveItems}
            searchPlaceholder={actions.categories.length > 8 ? "Find a category" : undefined}
            trigger={<IconButton label={`Options for ${label}`} tooltip="Options" icon={Ellipsis} size="sm" />}
          />
        </span>
      ) : null}
    </li>
  );
}

/** Direct messages, last, collapsible like a category. Collapsed, it keeps the open one and unread ones. */
export function DirectSection({ channels, collapsed, onToggle, activeId, row, onNew }: { channels: ChannelSummary[]; collapsed: boolean; onToggle: () => void; activeId: string | null; row: (channel: ChannelSummary) => ReactNode; onNew?: () => void }) {
  const shown = collapsed ? channels.filter((c) => c.id === activeId || c.mentioned || (c.unreadCount > 0 && !c.muted)) : channels;
  return (
    <section aria-labelledby="chat-section-direct" className="bb-chatcat">
      <div className="bb-chatcat__head">
        <h3 id="chat-section-direct" className="bb-sidebar__group bb-label m-0 min-w-0 flex-1">
          <button type="button" className="bb-chatcat__toggle" aria-expanded={!collapsed} onClick={onToggle}>
            <span className="min-w-0 truncate">Direct messages</span>
            <ChevronDown className={cx("bb-ico bb-chatcat__chev", collapsed && "is-collapsed")} aria-hidden />
          </button>
        </h3>
        {onNew ? (
          <span className="bb-chatcat__tools">
            <IconButton label="New message" tooltip="New message" icon={Plus} size="sm" onClick={onNew} />
          </span>
        ) : null}
      </div>
      {shown.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {shown.map((channel) => (
            <li key={channel.id}>{row(channel)}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
