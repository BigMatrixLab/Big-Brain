"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Archive, BellOff, Hash, Lock, MessageSquare, Plus, SearchX, Users } from "lucide-react";
import type { ChannelGroups, ChannelSummary } from "@big-brain/types";
import { Avatar, Button, EmptyState, SearchField, cx, useGlide } from "@big-brain/ui";
import { RoomPresence, useRoomPresence } from "@/modules/voice/components/room-presence";
import { useVoice } from "@/modules/voice/components/voice-provider";
import { chatHref, filterChannels } from "../lib/chat-view";

export interface ChannelListProps {
  groups: ChannelGroups;
  activeId: string | null;
  onNewChannel: () => void;
  onNewMessage: () => void;
}

type SectionKey = keyof Omit<ChannelGroups, "canCreateChannel">;

const SHOW_ARCHIVED_KEY = "bb.chat.showArchived";

function readShowArchived(): boolean {
  try {
    return globalThis.localStorage?.getItem(SHOW_ARCHIVED_KEY) === "1";
  } catch {
    return false;
  }
}

const SECTIONS: { key: SectionKey; title: string }[] = [
  { key: "projects", title: "Projects" },
  { key: "company", title: "Channels" },
  { key: "private", title: "Private channels" },
  { key: "direct", title: "Direct messages" },
];

/** The left column: find a conversation, start one, and every conversation in sections. */
export function ChannelList({ groups, activeId, onNewChannel, onNewMessage }: ChannelListProps) {
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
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

  const searching = query.trim() !== "";
  const found = filterChannels(groups, query);
  // Archived channels stay out of the way until asked for. A search still finds them, and the open one always shows.
  const keep = (c: ChannelSummary) => !c.archived || showArchived || searching || c.id === activeId;
  const shown = Object.fromEntries(SECTIONS.map(({ key }) => [key, found[key].filter(keep)])) as Record<SectionKey, ChannelSummary[]>;
  const archivedCount = SECTIONS.reduce((n, s) => n + groups[s.key].filter((c) => c.archived).length, 0);
  const total = SECTIONS.reduce((n, s) => n + groups[s.key].length, 0);
  const matches = SECTIONS.reduce((n, s) => n + shown[s.key].length, 0);
  // Who is in each room, without joining. Rooms are on by default only for projects and DMs.
  const { status } = useVoice();
  const voiceIds = SECTIONS.flatMap(({ key }) => shown[key].filter((c) => !c.archived).map((c) => c.id));
  const voice = useRoomPresence(voiceIds, status?.configured ?? false);

  return (
    <nav aria-label="Conversations" className="bb-chatlist flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 border-b border-separator p-3">
        <SearchField
          label="Find a conversation"
          placeholder="Find a conversation"
          value={query}
          onValueChange={setQuery}
          className="w-full"
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={MessageSquare} onClick={onNewMessage} className="flex-1">
            New message
          </Button>
          {groups.canCreateChannel && (
            <Button size="sm" variant="secondary" icon={Plus} onClick={onNewChannel} className="flex-1">
              New channel
            </Button>
          )}
        </div>
      </div>

      {/* Same 12px side inset as the search and the buttons above, so the rows line up with them. */}
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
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
        ) : matches === 0 ? (
          <EmptyState icon={SearchX} title={`No conversations match “${query.trim()}”`} headingLevel={3} className="mt-6">
            Check the spelling, or search by a person&apos;s name.
          </EmptyState>
        ) : (
          SECTIONS.map(({ key, title }) =>
            shown[key].length === 0 ? null : (
              <section key={key} aria-labelledby={`chat-section-${key}`}>
                <h3 id={`chat-section-${key}`} className="bb-sidebar__group bb-label m-0">
                  {title}
                </h3>
                <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                  {shown[key].map((channel) => (
                    <li key={channel.id}>
                      <ChannelRow channel={channel} active={channel.id === activeId} />
                      <RoomPresence conversationId={channel.id} summary={voice.get(channel.id)} />
                    </li>
                  ))}
                </ul>
              </section>
            ),
          )
        )}
        {archivedCount > 0 && !searching ? (
          <button type="button" className="bb-nav bb-chatlist__archived mt-3 text-text-muted" aria-pressed={showArchived} onClick={toggleArchived}>
            <Archive className="bb-ico" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{showArchived ? "Hide archived" : "Show archived"}</span>
            <span className="bb-nav__count">{archivedCount}</span>
          </button>
        ) : null}
      </div>
    </nav>
  );
}

function ChannelIcon({ channel }: { channel: ChannelSummary }) {
  if (channel.kind === "dm") {
    const [first, ...rest] = channel.people;
    if (first && rest.length === 0) {
      return <Avatar name={first.name} color={first.role.color} size="sm" presence={first.presence} />;
    }
    return <Users className="bb-ico" aria-hidden />;
  }
  if (channel.kind === "private") return <Lock className="bb-ico" aria-hidden />;
  return <Hash className="bb-ico" aria-hidden />;
}

function ChannelRow({ channel, active }: { channel: ChannelSummary; active: boolean }) {
  const unread = channel.unreadCount > 0;
  const kindWord = channel.kind === "dm" ? "Direct message" : channel.kind === "private" ? "Private channel" : "Channel";
  return (
    <Link
      href={chatHref(channel.id)}
      scroll={false}
      className={cx("bb-nav min-w-0", active && "is-active", channel.muted && !active && "text-text-muted")}
      aria-current={active ? "page" : undefined}
      data-channel-id={channel.id}
    >
      <ChannelIcon channel={channel} />
      <span className="bb-sr">{kindWord}: </span>
      <span className={cx("min-w-0 flex-1 truncate", unread && !channel.muted && "font-semibold")}>{channel.name}</span>
      {channel.archived && (
        <span title="Archived" className="inline-flex">
          <Archive className="bb-ico" aria-hidden />
          <span className="bb-sr">, archived</span>
        </span>
      )}
      {channel.muted && (
        <span title="Muted" className="inline-flex">
          <BellOff className="bb-ico" aria-hidden />
          <span className="bb-sr">, muted</span>
        </span>
      )}
      {channel.mentioned ? (
        <span className="bb-nav__dot" title="Mentions you">
          <span className="bb-sr">, {channel.unreadCount} unread, mentions you</span>
        </span>
      ) : unread ? (
        <span className="bb-nav__count">
          {channel.unreadCount > 99 ? "99+" : channel.unreadCount}
          <span className="bb-sr"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}
