"use client";

import { Fragment } from "react";
import { CircleAlert, MessageSquare, RotateCcw } from "lucide-react";
import type { ChannelDetail } from "@big-brain/types";
import {
  Button,
  ChatDayDivider,
  ChatLog,
  ClutterLine,
  EmptyState,
  Spinner,
} from "@big-brain/ui";
import { buildTimeline, clutterLabel } from "../lib/chat-view";
import type { Receipts } from "../lib/read-receipts";
import { MessageReceipts } from "./message-receipts";
import { ChannelStart } from "./conversation-states";
import { MessageRow, type MessageHandlers } from "./message-row";

interface MessageHistoryProps {
  detail: ChannelDetail;
  title: string;
  hasOlder: boolean;
  olderState: "idle" | "busy" | "error";
  onLoadOlder: () => void;
  empty: boolean;
  timeline: ReturnType<typeof buildTimeline>;
  onToggleClutter: (key: string) => void;
  viewerId: string;
  editingId: string | null;
  highlight: string | null;
  /** Ids of the messages the viewer saved. */
  savedIds: ReadonlySet<string>;
  handlers: MessageHandlers;
  /** Who has read up to which message, by message id. */
  receipts: ReadonlyMap<string, Receipts>;
}

/** What sits in the scrolling log: older-history loader or the channel start, then the empty state or the messages. */
export function MessageHistory({
  detail,
  title,
  hasOlder,
  olderState,
  onLoadOlder,
  empty,
  timeline,
  onToggleClutter,
  viewerId,
  editingId,
  highlight,
  savedIds,
  handlers,
  receipts,
}: MessageHistoryProps) {
  const byDay = groupByDay(timeline);
  return (
    <>
      {hasOlder ? (
        <div className="flex min-h-12 items-center justify-center py-2">
          {olderState === "busy" ? (
            <Spinner label="Loading older messages" />
          ) : olderState === "error" ? (
            <span className="flex flex-wrap items-center justify-center gap-2 text-[13px] text-danger">
              <CircleAlert className="bb-ico" aria-hidden />
              <span role="alert">Could not load older messages.</span>
              <Button
                size="sm"
                variant="secondary"
                icon={RotateCcw}
                onClick={onLoadOlder}
              >
                Retry
              </Button>
            </span>
          ) : (
            <Button size="sm" variant="ghost" onClick={onLoadOlder}>
              Load older messages
            </Button>
          )}
        </div>
      ) : (
        !empty && <ChannelStart detail={detail} title={title} />
      )}

      {empty ? (
        <EmptyState
          icon={MessageSquare}
          title={
            detail.kind === "dm"
              ? `Say hello to ${detail.people[0]?.handle ?? detail.name}`
              : `Say hello in ${title}`
          }
          headingLevel={3}
          className="mx-auto mt-10 max-w-md"
        >
          {detail.kind === "dm"
            ? "This is the start of your conversation. Only the people in it can read it."
            : `This is the start of ${title}. Its ${detail.memberCount} members will see what you post.`}
        </EmptyState>
      ) : (
        <ChatLog label={`Messages in ${title}`}>
          {/* One block per day. The floating day pill sticks inside its own block only, so as the next day
              scrolls in, it pushes the earlier pill away instead of stacking under it. */}
          {byDay.map((block) => (
            <div key={block[0]!.key} className="flex min-w-0 flex-col gap-1">
              {block.map((entry) => {
                if (entry.type === "day")
                  return <ChatDayDivider key={entry.key} date={entry.date} />;
                if (entry.type === "new")
                  return (
                    <div
                      key={entry.key}
                      data-new-line=""
                      className="bb-daydivider text-accent-text before:bg-accent after:bg-accent"
                      role="separator"
                      aria-label="New messages"
                    >
                      <span className="bb-label text-accent-text">
                        New messages
                      </span>
                    </div>
                  );
                if (entry.type === "clutter")
                  return (
                    <ClutterLine
                      key={entry.key}
                      label={clutterLabel(entry.count)}
                      expanded={entry.expanded}
                      onToggle={() => onToggleClutter(entry.key)}
                    />
                  );
                return (
                  <Fragment key={entry.key}>
                    <MessageRow
                      message={entry.message}
                      grouped={entry.grouped}
                      viewerId={viewerId}
                      editing={editingId === entry.message.data.id}
                      highlighted={highlight === entry.message.data.id}
                      canPost={detail.canPost}
                      canReact={!detail.archived}
                      saved={savedIds.has(entry.message.data.id)}
                      handlers={handlers}
                    />
                    <MessageReceipts receipts={receipts.get(entry.message.data.id)} />
                  </Fragment>
                );
              })}
            </div>
          ))}
        </ChatLog>
      )}
    </>
  );
}

type TimelineEntry = ReturnType<typeof buildTimeline>[number];

/** Splits the timeline so each day divider starts a new block (entries before the first divider form their own). */
function groupByDay(timeline: TimelineEntry[]): TimelineEntry[][] {
  const blocks: TimelineEntry[][] = [];
  for (const entry of timeline) {
    if (entry.type === "day" || blocks.length === 0) blocks.push([entry]);
    else blocks[blocks.length - 1]!.push(entry);
  }
  return blocks;
}
