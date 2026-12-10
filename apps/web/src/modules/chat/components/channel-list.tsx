"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Bookmark, FolderPlus, Hash, MessageSquare, SearchX, ShieldCheck, Trash2 } from "lucide-react";
import type { ChannelGroups, ChannelSummary, ChatCategory, VoiceChannel } from "@big-brain/types";
import { Button, EmptyState, SearchField, cx, useGlide, useToast, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { RoomPresence, useRoomPresence } from "@/modules/voice/components/room-presence";
import { NewVoiceChannelDialog } from "@/modules/voice/components/new-voice-channel-dialog";
import { RoomAccessDialog } from "@/modules/voice/components/room-access-dialog";
import { useVoiceChannels } from "@/modules/voice/components/voice-channel-section";
import { usePresenceFeed } from "@/modules/voice/lib/presence";
import { VoiceDock } from "@/modules/voice/components/voice-dock";
import { useVoice } from "@/modules/voice/components/voice-provider";
import { useStoredValue } from "@/shell/storage";
import { arrangeCategories, moveBefore, nudge, type CategoryBlock, type ChatDragItem } from "../lib/categories";
import { chatHref, filterChannels } from "../lib/chat-view";
import { ArchiveChannelDialog } from "./archive-channel-dialog";
import { CategoryNameDialog, DeleteCategoryDialog } from "./category-dialogs";
import { DeleteChannelDialog } from "./delete-channel-dialog";
import { CategorySection, DirectSection, type CategoryActions } from "./category-section";
import { ChannelRow } from "./channel-row";

export interface ChannelListProps {
  groups: ChannelGroups;
  activeId: string | null;
  /** The voice channel or call open in the main area. */
  activeVoiceId?: string | null;
  /** The Saved messages view is open. */
  savedActive?: boolean;
  /** Opens New channel; with a category, the new channel goes into it. */
  onNewChannel: (categoryId?: string) => void;
  onNewMessage: () => void;
  /** Categories or channel places changed: load the list again. */
  onChanged?: () => void;
}

const SHOW_ARCHIVED_KEY = "bb.chat.showArchived";
const COLLAPSED_KEY = "bb.chat.collapsed";
const DM_SECTION = "dm";

function readShowArchived(): boolean {
  try {
    return globalThis.localStorage?.getItem(SHOW_ARCHIVED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Which categories are collapsed in this browser. */
function useCollapsed(): [Set<string>, (id: string) => void] {
  const [raw, setRaw] = useStoredValue<string>(COLLAPSED_KEY, (v) => v ?? "", "");
  const set = new Set(raw.split(",").filter(Boolean));
  const toggle = (id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setRaw([...next].join(","));
  };
  return [set, toggle];
}

type Dialog =
  | { type: "new-category" }
  | { type: "rename"; category: ChatCategory }
  | { type: "delete"; category: ChatCategory }
  | { type: "new-voice"; categoryId: string }
  | { type: "archive"; channel: ChannelSummary }
  | { type: "delete-text"; channel: ChannelSummary }
  | { type: "delete-voice"; channel: VoiceChannel }
  | { type: "voice-access"; channel: VoiceChannel };

/**
 * The left column, Discord style: find a conversation, start one, then categories holding text and voice
 * channels together (collapsible, remembered in this browser), and direct messages last. Admins and Superadmins
 * add categories, drag channels and categories into place, and move them from the menus.
 */
export function ChannelList({ groups, activeId, activeVoiceId = null, savedActive = false, onNewChannel, onNewMessage, onChanged }: ChannelListProps) {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [collapsed, toggleCollapsed] = useCollapsed();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [archiving, setArchiving] = useState(false);
  const router = useRouter();
  // The open conversation's fill and the hover fill slide between rows, across sections.
  const listRef = useRef<HTMLDivElement>(null);
  useGlide(listRef, ".bb-nav:not(.bb-chatlist__archived)");
  useEffect(() => setShowArchived(readShowArchived()), []);
  const toggleArchived = () => {
    const next = !showArchived;
    setShowArchived(next);
    try {
      globalThis.localStorage?.setItem(SHOW_ARCHIVED_KEY, next ? "1" : "0");
    } catch {
      // Remembering the choice is a convenience; private windows may block it.
    }
  };

  const { status, snap } = useVoice();
  const configured = status?.configured ?? false;
  // Voice channels always show under their label; joining says so when voice is not set up yet.
  const voice = useVoiceChannels(true);
  const manage = groups.canManageCategories ?? false;

  const searching = query.trim() !== "";
  const q = query.trim().toLowerCase();
  const found = filterChannels(groups, query);
  // Archived channels stay out of the way until asked for. A search still finds them, and the open one always shows.
  const keep = (c: ChannelSummary) => !c.archived || showArchived || searching || c.id === activeId;
  const shown = { projects: found.projects.filter(keep), company: found.company.filter(keep), private: found.private.filter(keep), direct: found.direct.filter(keep), categories: groups.categories };
  const voiceShown = voice.items.filter((c) => !q || c.name.toLowerCase().includes(q) || (c.projectName ?? "").toLowerCase().includes(q));
  const blocks = arrangeCategories(shown, voiceShown);
  // Every channel the Admin can place, whatever the search or archive filter: moves write whole category lists.
  const full = arrangeCategories(groups, voice.items);
  const archivedCount = [...groups.projects, ...groups.company, ...groups.private, ...groups.direct].filter((c) => c.archived).length;
  const total = groups.projects.length + groups.company.length + groups.private.length + groups.direct.length + voice.items.length;
  // Admins always see Meetings (with its + to add one) and their own categories, even while empty. Meetings waits
  // for its first list, so it never says "No meeting rooms yet" while the rooms are still on their way.
  const visible = blocks.filter((b) => b.text.length > 0 || b.voice.length > 0 || (manage && !searching && (b.category.kind === "custom" || (b.category.kind === "voice" && voice.loaded))));
  const matches = visible.reduce((n, b) => n + b.text.length + b.voice.length, 0) + shown.direct.length;

  // Who is in each DM's call, without joining. Voice channels list their own people.
  const dmIds = shown.direct.filter((c) => !c.archived).map((c) => c.id);
  const dmVoice = useRoomPresence(dmIds, configured);
  // Huddles: the channels' presence is listed together, once a minute, and shown on their rows.
  useRoomPresence([...shown.projects, ...shown.company, ...shown.private].filter((c) => !c.archived).map((c) => c.id), configured);
  // One presence socket for every voice channel and DM call in the list.
  usePresenceFeed(configured, [...voice.items.map((c) => c.id), ...groups.direct.map((c) => c.id)]);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    try {
      await work();
      onChanged?.();
      voice.reload();
      if (done) toast({ title: done });
    } catch (e) {
      toast({ tone: "danger", title: "That did not work", description: e instanceof Error ? e.message : undefined });
    }
  };

  const blockOf = (id: string) => full.find((b) => b.category.id === id);
  const place = (target: CategoryBlock, text: string[], voiceIds: string[]) => api.chat.placeInCategory(target.category.id, { text, voice: voiceIds });

  const actions: CategoryActions = {
    manage,
    canAddVoice: true,
    /** A channel dropped on a category (at the end) or on a row of it (just before that row). */
    drop: (item: ChatDragItem, categoryId: string, before: ChatDragItem | null) => {
      const target = blockOf(categoryId);
      if (!target) return;
      if (item.type === "category") {
        const order = moveBefore(
          full.map((b) => b.category.id),
          item.id,
          before?.type === "category" ? before.id : categoryId,
        );
        void run(() => api.chat.orderCategories(order));
        return;
      }
      const beforeId = before && before.type === item.type ? before.id : null;
      if (item.type === "text") void run(() => place(target, moveBefore(target.text.map((c) => c.id), item.id, beforeId), []));
      else void run(() => place(target, [], moveBefore(target.voice.map((c) => c.id), item.id, beforeId)));
    },
    moveTo: (item, categoryId) => {
      const target = blockOf(categoryId);
      if (!target) return;
      const name = target.category.name;
      if (item.type === "text") void run(() => place(target, [...target.text.map((c) => c.id).filter((id) => id !== item.id), item.id], []), `Moved to ${name}`);
      else if (item.type === "voice") void run(() => place(target, [], [...target.voice.map((c) => c.id).filter((id) => id !== item.id), item.id]), `Moved to ${name}`);
    },
    nudge: (item, categoryId, delta) => {
      const target = blockOf(categoryId);
      if (!target) return;
      if (item.type === "category") void run(() => api.chat.orderCategories(nudge(full.map((b) => b.category.id), item.id, delta)));
      else if (item.type === "text") void run(() => place(target, nudge(target.text.map((c) => c.id), item.id, delta), []));
      else void run(() => place(target, [], nudge(target.voice.map((c) => c.id), item.id, delta)));
    },
    rename: (category) => setDialog({ type: "rename", category }),
    remove: (category) => setDialog({ type: "delete", category }),
    newText: (categoryId) => onNewChannel(categoryId),
    newVoice: (categoryId) => setDialog({ type: "new-voice", categoryId }),
    categories: full.map((b) => b.category),
    rowMenu: (item): MenuEntry[] => {
      if (item.type === "text") {
        const channel = [...groups.projects, ...groups.company, ...groups.private].find((c) => c.id === item.id);
        if (!channel) return [];
        return [
          ...(channel.canArchive
            ? [
                channel.archived
                  ? { id: "restore", label: "Restore channel", icon: ArchiveRestore, onSelect: () => void run(() => api.chat.setArchived(channel.id, false), `#${channel.name} restored`) }
                  : { id: "archive", label: "Archive channel", description: "Read-only; nothing is deleted", icon: Archive, onSelect: () => setDialog({ type: "archive", channel }) },
              ]
            : []),
          ...(channel.canDelete ? [{ id: "delete", label: "Delete channel", icon: Trash2, danger: true, onSelect: () => setDialog({ type: "delete-text", channel }) }] : []),
        ];
      }
      if (item.type === "voice") {
        const channel = voice.items.find((c) => c.id === item.id);
        return channel
          ? [
              { id: "access", label: "Who can use it", description: channel.inviteOnly ? "Only chosen people" : "Audience, allowed and blocked people", icon: ShieldCheck, onSelect: () => setDialog({ type: "voice-access", channel }) },
              { id: "delete", label: "Delete meeting room", icon: Trash2, danger: true, onSelect: () => setDialog({ type: "delete-voice", channel }) },
            ]
          : [];
      }
      return [];
    },
  };

  return (
    <nav aria-label="Conversations" className="bb-chatlist flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 border-b border-separator p-3">
        <SearchField label="Find a conversation" placeholder="Find a conversation" value={query} onValueChange={setQuery} className="w-full" />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={MessageSquare} onClick={onNewMessage} className="flex-1">
            New message
          </Button>
          {groups.canCreateChannel && (
            <Button size="sm" variant="secondary" icon={Hash} onClick={() => onNewChannel()} className="flex-1">
              New channel
            </Button>
          )}
        </div>
      </div>

      {/* Same 12px side inset as the search and the buttons above, so the rows line up with them. */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <Link href="/chat/?saved=1" scroll={false} className={cx("bb-nav mt-2 min-w-0", savedActive && "is-active")} aria-current={savedActive ? "page" : undefined}>
          <Bookmark className="bb-ico" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Saved</span>
        </Link>
        {total === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No conversations yet"
            headingLevel={3}
            className="mt-6"
            action={
              <Button icon={MessageSquare} onClick={onNewMessage}>
                New message
              </Button>
            }
          >
            Your project channels and messages show up here. Start a message to talk to someone.
          </EmptyState>
        ) : matches === 0 && searching ? (
          <EmptyState icon={SearchX} title={`No conversations match “${query.trim()}”`} headingLevel={3} className="mt-6">
            Check the spelling, or search by a person&apos;s name.
          </EmptyState>
        ) : (
          <>
            {visible.map((block, i) => (
              <CategorySection
                key={block.category.id}
                block={block}
                first={i === 0}
                last={i === visible.length - 1}
                collapsed={!searching && collapsed.has(block.category.id)}
                onToggle={() => toggleCollapsed(block.category.id)}
                activeId={activeId}
                activeVoiceId={activeVoiceId}
                connectedRoomId={snap.phase !== "idle" ? snap.roomId : null}
                liveCount={(c: VoiceChannel) => (snap.roomId === c.id && snap.room ? new Set(snap.room.devices.map((d) => d.userId)).size : null)}
                actions={actions}
              />
            ))}
            {shown.direct.length > 0 ? (
              <DirectSection
                channels={shown.direct}
                collapsed={!searching && collapsed.has(DM_SECTION)}
                onToggle={() => toggleCollapsed(DM_SECTION)}
                activeId={activeId}
                row={(channel) => (
                  <>
                    <ChannelRow channel={channel} active={channel.id === activeId} />
                    <RoomPresence conversationId={channel.id} summary={dmVoice.get(channel.id)} />
                  </>
                )}
              />
            ) : null}
          </>
        )}
        {archivedCount > 0 && !searching ? (
          <button type="button" className="bb-nav bb-chatlist__archived mt-3 text-text-muted" aria-pressed={showArchived} onClick={toggleArchived}>
            <Archive className="bb-ico" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{showArchived ? "Hide archived" : "Show archived"}</span>
            <span className="bb-nav__count">{archivedCount}</span>
          </button>
        ) : null}
        {manage && !searching ? (
          <button type="button" className="bb-nav bb-chatlist__archived mt-2 text-text-muted" onClick={() => setDialog({ type: "new-category" })}>
            <FolderPlus className="bb-ico" aria-hidden />
            <span className="min-w-0 flex-1 truncate">New category</span>
          </button>
        ) : null}
      </div>
      {/* The voice dock sits at the foot of the column while connected (approved voice.html, V6); phones keep the capsule. */}
      {/* Hidden while the meeting itself is open: its own bar has the controls. */}
      {snap.phase !== "idle" && snap.roomId && activeVoiceId !== snap.roomId ? (
        <div className="bb-vc-chat-foot hidden md:block">
          <VoiceDock placement="panel" />
        </div>
      ) : null}

      {dialog?.type === "new-category" ? (
        <CategoryNameDialog onClose={() => setDialog(null)} onSave={(name) => api.chat.createCategory(name).then((c) => { onChanged?.(); toast({ title: `Category "${c.name}" created` }); })} />
      ) : null}
      {dialog?.type === "rename" ? (
        <CategoryNameDialog category={dialog.category} onClose={() => setDialog(null)} onSave={(name) => api.chat.renameCategory(dialog.category.id, name).then(() => onChanged?.())} />
      ) : null}
      {dialog?.type === "delete" ? (
        <DeleteCategoryDialog
          category={dialog.category}
          onClose={() => setDialog(null)}
          onDelete={() =>
            api.chat.deleteCategory(dialog.category.id).then(() => {
              onChanged?.();
              voice.reload();
              toast({ title: `Category "${dialog.category.name}" deleted`, description: "Its channels went back to their own categories." });
            })
          }
        />
      ) : null}
      {dialog?.type === "archive" ? (
        <ArchiveChannelDialog
          open
          title={`#${dialog.channel.name}`}
          memberCount={dialog.channel.memberCount}
          archiving={archiving}
          onClose={() => setDialog(null)}
          onArchive={() => {
            setArchiving(true);
            void run(() => api.chat.setArchived(dialog.channel.id, true), `#${dialog.channel.name} archived`).finally(() => {
              setArchiving(false);
              setDialog(null);
            });
          }}
        />
      ) : null}
      {dialog?.type === "delete-text" ? (
        <DeleteChannelDialog
          title={`#${dialog.channel.name}`}
          confirmName={dialog.channel.name}
          onClose={() => setDialog(null)}
          onDelete={async () => {
            await api.chat.deleteChannel(dialog.channel.id);
            if (activeId === dialog.channel.id) router.push(chatHref(null), { scroll: false });
            onChanged?.();
            toast({ title: `#${dialog.channel.name} deleted` });
          }}
        />
      ) : null}
      {dialog?.type === "voice-access" ? <RoomAccessDialog channel={dialog.channel} onClose={() => setDialog(null)} onSaved={() => voice.reload()} /> : null}
      {dialog?.type === "delete-voice" ? (
        <DeleteChannelDialog
          voice
          title={dialog.channel.name}
          confirmName={dialog.channel.name}
          onClose={() => setDialog(null)}
          onDelete={async () => {
            await api.voice.deleteChannel(dialog.channel.id);
            if (activeVoiceId === dialog.channel.id) router.push(chatHref(null), { scroll: false });
            voice.reload();
            toast({ title: `Meeting room ${dialog.channel.name} deleted` });
          }}
        />
      ) : null}
      {manage ? (
        <NewVoiceChannelDialog
          open={dialog?.type === "new-voice"}
          onClose={() => setDialog(null)}
          onCreated={(channel) => {
            const target = dialog?.type === "new-voice" ? blockOf(dialog.categoryId) : undefined;
            setDialog(null);
            if (target && channel.categoryId !== target.category.id) void run(() => place(target, [], [...target.voice.map((c) => c.id), channel.id]), `Meeting room added to ${target.category.name}`);
            else voice.reload();
          }}
        />
      ) : null}
    </nav>
  );
}
