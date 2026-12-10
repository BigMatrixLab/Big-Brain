"use client";

import { CircleAlert, Hash, Lock, MessageSquare, RotateCcw, Search, SearchX } from "lucide-react";
import type { ChatSearchHit } from "@big-brain/types";
import { formatDateTime, formatShortDate, parseChatSearch } from "@big-brain/shared";
import { Avatar, Button, EmptyState, LoadingRegion, RoleName, SkeletonItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { channelTitle, splitHighlight } from "../lib/chat-view";

export interface SearchResultsProps {
  query: string;
  /** Limit to this conversation; null searches everywhere the viewer may read. */
  channelId: string | null;
  /** "#scriptor", for the empty state. */
  scopeLabel: string;
  onOpen: (hit: ChatSearchHit) => void;
}

/** Messages that match, newest first. Each opens the conversation at that message. */
export function SearchResults({ query, channelId, scopeLabel, onOpen }: SearchResultsProps) {
  const q = query.trim();
  const parsed = parseChatSearch(q);
  const ready = parsed.filtered ? parsed.text.length !== 1 : q.length >= 2;
  const hits = useResource(
    () => (ready ? api.chat.search({ q, channelId: channelId ?? undefined }) : Promise.resolve([] as ChatSearchHit[])),
    [q, channelId, ready],
  );

  if (!ready) {
    return (
      <EmptyState icon={Search} title="Search messages" headingLevel={3} className="mt-8">
        Type at least 2 characters to search {scopeLabel}. Narrow it with from:name, in:channel, has:file, has:link, has:poll, is:urgent, before:2026-11-20 or after:2026-11-01.
      </EmptyState>
    );
  }
  if (hits.status === "loading") {
    return (
      <LoadingRegion label="Searching messages" className="flex flex-col gap-4 p-4">
        {[0, 1, 2].map((i) => (
          <SkeletonItem key={i} leading="avatar" />
        ))}
      </LoadingRegion>
    );
  }
  if (hits.status === "error") {
    return (
      <div className="p-4">
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not search messages"
          headingLevel={3}
          className="bb-empty--danger"
          action={
            <Button icon={RotateCcw} onClick={hits.reload}>
              Retry
            </Button>
          }
        >
          {hits.error.message}
        </EmptyState>
      </div>
    );
  }
  if (hits.data.length === 0) {
    return (
      <EmptyState icon={SearchX} title={`No messages match “${q}”`} headingLevel={3} className="mt-8">
        Nothing in {scopeLabel}. Try another word, or search everywhere.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-1 p-2">
      <p className="bb-muted m-0 px-3 py-2 text-[13px]" role="status">
        {hits.data.length === 50 ? "50 or more" : hits.data.length} {hits.data.length === 1 ? "message" : "messages"} in {scopeLabel}
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {hits.data.map((hit) => {
          const { message, channel } = hit;
          const ChannelIcon = channel.kind === "private" ? Lock : channel.kind === "dm" ? MessageSquare : Hash;
          return (
            <li key={message.id}>
              <button
                type="button"
                onClick={() => onOpen(hit)}
                className="flex w-full cursor-pointer gap-3 rounded-card border-0 bg-transparent p-3 text-left font-[inherit] text-text hover:bg-surface-raised focus-visible:shadow-focus focus-visible:outline-none"
              >
                {message.author && <Avatar name={message.author.name} src={message.author.avatarUrl} color={message.author.role.color} size="sm" />}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                    {message.author && <RoleName name={message.author.name} color={message.author.role.color} />}
                    <span className="bb-muted inline-flex items-center gap-1">
                      <ChannelIcon className="bb-ico" aria-hidden />
                      {channelTitle(channel).replace(/^#/, "")}
                      {message.threadRootId ? " · in a thread" : ""}
                    </span>
                    <time className="bb-msg__time" dateTime={message.createdAt} title={formatDateTime(message.createdAt)}>
                      {formatShortDate(message.createdAt)}
                    </time>
                  </span>
                  <span className="line-clamp-3 break-words text-[14px]">
                    {splitHighlight(message.text, q).map((part, i) =>
                      part.match ? (
                        <mark key={i} className="rounded-sm bg-accent-soft px-0.5 font-semibold text-accent-text">
                          {part.text}
                        </mark>
                      ) : (
                        <span key={i}>{part.text}</span>
                      ),
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
