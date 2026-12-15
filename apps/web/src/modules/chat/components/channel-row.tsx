"use client";

import Link from "next/link";
import { Archive, BellOff, Hash, Headphones, Lock, Users } from "lucide-react";
import type { ChannelSummary } from "@big-brain/types";
import { Avatar, RollingNumber, cx } from "@big-brain/ui";
import { useHuddleCount } from "@/modules/voice/components/room-presence";
import { chatHref } from "../lib/chat-view";
function ChannelIcon({ channel }: { channel: ChannelSummary }) {
  if (channel.kind === "dm") {
    const [first, ...rest] = channel.people;
    if (first && rest.length === 0) {
      return <Avatar name={first.name} src={first.avatarUrl} color={first.role.color} size="sm" presence={first.presence} />;
    }
    return <Users className="bb-ico" aria-hidden />;
  }
  if (channel.kind === "private") return <Lock className="bb-ico" aria-hidden />;
  return <Hash className="bb-ico" aria-hidden />;
}

export function ChannelRow({ channel, active }: { channel: ChannelSummary; active: boolean }) {
  const unread = channel.unreadCount > 0;
  const huddle = useHuddleCount(channel.kind === "dm" ? "" : channel.id);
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
      {huddle > 0 && (
        <span title={`Meeting in progress, ${huddle} ${huddle === 1 ? "person" : "people"}`} className="inline-flex items-center gap-0.5 text-accent-text">
          <Headphones className="bb-ico" aria-hidden />
          <span className="type-meta">{huddle}</span>
          <span className="bb-sr"> in a meeting</span>
        </span>
      )}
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
          <RollingNumber value={channel.unreadCount > 99 ? "99+" : channel.unreadCount} />
          <span className="bb-sr"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}
