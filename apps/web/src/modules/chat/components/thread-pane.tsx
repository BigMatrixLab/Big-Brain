"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { ArrowLeft, CircleAlert, RotateCcw, X } from "lucide-react";
import type { ChatAttachmentInput, ChatEvent, ChatMessageRecord, ChatPerson, ChatThread, SendGifInput, SendPollInput } from "@big-brain/types";
import { Button, ChatLog, Checkbox, EmptyState, IconButton, LoadingRegion, Skeleton, SkeletonText, shouldGroupMessages } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { channelTitle, mergeRecords, toViewMessage, type ViewMessage } from "../lib/chat-view";
import { placeReceipts, withRead, withoutSentOnceSeen } from "../lib/read-receipts";
import { MessageReceipts } from "./message-receipts";
import { MessageComposer } from "./message-composer";
import { MessageRow, type MessageHandlers } from "./message-row";
import { useMessageActions } from "./use-message-actions";

/** The root inside its own thread: the "N replies" link would only open the same thread again. */
function withoutReplyLink(view: ViewMessage): ViewMessage {
  return { ...view, data: { ...view.data, replyCount: 0 } };
}

export interface ThreadPaneProps {
  rootId: string;
  channelId: string;
  viewerId: string;
  members: ChatPerson[];
  /** A message from this thread to scroll to and highlight. */
  focusMessageId?: string | null;
  onClose: () => void;
  /** The root or a reply that also shows in the channel changed. */
  onChannelRecord: (record: ChatMessageRecord) => void;
  /** Where the conversation hands over its live events while this thread is open. */
  events: MutableRefObject<((event: ChatEvent) => void) | null>;
}

/**
 * Replies to one message. A side pane on wide screens, full screen on phones.
 * Sending keeps your text on failure, with the reason under the composer.
 */
export function ThreadPane({ rootId, channelId, viewerId, members, focusMessageId, onClose, onChannelRecord, events }: ThreadPaneProps) {
  const thread = useResource(() => api.chat.thread(rootId), [rootId], { keepOnReload: true });
  const [alsoInChannel, setAlsoInChannel] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(focusMessageId ?? null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stick = useRef(true);
  const setThread = thread.setData;
  const dataRef = useRef<ChatThread | undefined>(undefined);
  dataRef.current = thread.data;

  const onRecord = useCallback(
    (record: ChatMessageRecord) => {
      setThread((t: ChatThread) =>
        record.id === t.root.id ? { ...t, root: record } : { ...t, replies: mergeRecords(t.replies, [record]) },
      );
      if (record.id === rootId || record.alsoInChannel) onChannelRecord(record);
    },
    [setThread, rootId, onChannelRecord],
  );

  // Reading the thread moves the viewer's avatar to its last reply for everyone else.
  const unread = useRef(false);
  const markRead = useCallback(() => {
    unread.current = !stick.current || document.visibilityState !== "visible";
    if (!unread.current) api.chat.markThreadRead(rootId).catch(() => undefined);
  }, [rootId]);
  const reload = useRef(thread.reload);
  reload.current = thread.reload;
  const ready = thread.status === "ready";

  useEffect(() => {
    if (!ready) return;
    markRead();
    const onVisible = () => unread.current && markRead();
    document.addEventListener("visibilitychange", onVisible);
    events.current = (event) => {
      if (event.type === "reconnected") reload.current();
      const moved = (personId: string, at: string) =>
        setThread((t: ChatThread) => {
          const reads = withRead(t.reads ?? [], personId, at);
          return reads === t.reads ? t : { ...t, reads };
        });
      if (event.type === "read" && event.threadRootId === rootId) moved(event.personId, event.at);
      if (event.type !== "message" && event.type !== "message_updated") return;
      const { message } = event;
      if (message.id !== rootId && message.threadRootId !== rootId) return;
      setThread((t: ChatThread) => (message.id === rootId ? { ...t, root: message } : { ...t, replies: mergeRecords(t.replies, [message]) }));
      if (event.type !== "message" || message.author?.id === viewerId) return;
      if (message.author && !message.bot) moved(message.author.id, message.createdAt);
      markRead();
    };
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      events.current = null;
    };
  }, [ready, rootId, viewerId, events, setThread, markRead]);

  const actions = useMessageActions({ channelId, viewerId, onRecord });

  const handlers: MessageHandlers = {
    ...actions.handlers,
    onRetry: () => undefined,
    onDiscard: () => undefined,
  };

  useEffect(() => {
    // Phones show the thread full screen, so move focus into it.
    if (window.matchMedia("(max-width: 767px)").matches) headingRef.current?.focus();
  }, [rootId]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || thread.status !== "ready") return;
    if (highlight) {
      el.querySelector(`[data-message-id="${CSS.escape(highlight)}"]`)?.scrollIntoView({ block: "center" });
      const timer = window.setTimeout(() => setHighlight(null), 2500);
      return () => window.clearTimeout(timer);
    }
    if (stick.current) el.scrollTop = el.scrollHeight;
    return undefined;
  }, [thread.status, thread.data, highlight]);

  const send = async (text: string, attachments: ChatAttachmentInput[], clipId?: string, gif?: SendGifInput, poll?: SendPollInput) => {
    const reply = await api.chat.send(channelId, { text, attachments, threadRootId: rootId, alsoInChannel, clipId, gif, poll });
    stick.current = true;
    const current = dataRef.current;
    if (current) {
      const replies = mergeRecords(current.replies, [reply]);
      const root = { ...current.root, replyCount: replies.filter((r) => !r.deletedAt).length, lastReplyAt: reply.createdAt };
      setThread({ ...current, root, replies });
      onChannelRecord(root);
    }
    if (reply.alsoInChannel) onChannelRecord(reply);
  };

  const data = thread.status === "ready" ? thread.data : null;
  const reads = data?.reads ?? [];
  const [rootView, ...replyViews] = data
    ? withoutSentOnceSeen([data.root, ...data.replies.filter((r) => !r.deletedAt)].map((r) => toViewMessage(r, viewerId)), reads)
    : [];
  const receipts = placeReceipts(rootView ? [rootView, ...replyViews] : [], reads, members);

  const channel = data?.channel ?? null;
  const title = channel ? channelTitle(channel) : "";

  return (
    <aside
      aria-labelledby="chat-thread-title"
      className="fixed inset-0 z-50 flex flex-col bg-bg md:absolute md:inset-y-0 md:right-0 md:left-auto md:z-20 md:w-[380px] md:border-l md:border-separator md:bg-surface md:shadow-sheet xl:static xl:z-auto xl:w-[360px] xl:shrink-0 xl:shadow-none"
    >
      <header className="flex min-h-14 items-center gap-2 border-b border-separator px-2 py-2 md:px-3">
        <IconButton label={title ? `Back to ${title}` : "Back"} icon={ArrowLeft} onClick={onClose} className="md:hidden" />
        <div className="min-w-0 flex-1">
          <h2 id="chat-thread-title" ref={headingRef} tabIndex={-1} className="bb-section m-0 text-[15px] outline-none">
            Thread
          </h2>
          {title && <p className="bb-muted m-0 truncate text-[12px]">{title}</p>}
        </div>
        <IconButton label="Close thread" icon={X} shortcut="Escape" onClick={onClose} className="hidden md:inline-flex" />
      </header>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto py-3"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          if (stick.current && unread.current) markRead();
        }}
      >
        {thread.status === "loading" && (
          <LoadingRegion label="Loading thread" className="flex flex-col gap-5 px-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-3">
                <Skeleton shape="avatar" width={32} />
                <SkeletonText lines={["40%", "85%"]} className="flex-1" />
              </div>
            ))}
          </LoadingRegion>
        )}
        {thread.status === "error" && (
          <div className="px-3">
            <EmptyState
              alert
              icon={CircleAlert}
              title={thread.error.code === "not_found" ? "This thread is gone" : "Could not load the thread"}
              headingLevel={3}
              className="bb-empty--danger"
              action={
                thread.error.code === "not_found" ? undefined : (
                  <Button icon={RotateCcw} onClick={thread.reload}>
                    Retry
                  </Button>
                )
              }
            >
              {thread.error.message}
            </EmptyState>
          </div>
        )}
        {thread.status === "ready" && rootView && (
          <ChatLog label={`Thread in ${title}`}>
            <MessageRow
              message={withoutReplyLink(rootView)}
              grouped={false}
              viewerId={viewerId}
              editing={actions.editingId === thread.data.root.id}
              highlighted={highlight === thread.data.root.id}
              canPost={thread.data.channel.canPost}
              canReact={!thread.data.channel.archived}
              handlers={handlers}
            />
            <MessageReceipts receipts={receipts.get(rootId)} />
            <div className="bb-daydivider" role="separator">
              <span className="bb-label">
                {thread.data.replies.length === 0
                  ? "No replies yet"
                  : `${thread.data.replies.length} ${thread.data.replies.length === 1 ? "reply" : "replies"}`}
              </span>
            </div>
            {replyViews.map((view, i) => (
              <Fragment key={view.data.id}>
                <MessageRow
                  message={view}
                  grouped={shouldGroupMessages(replyViews[i - 1]?.data, view.data)}
                  viewerId={viewerId}
                  editing={actions.editingId === view.data.id}
                  highlighted={highlight === view.data.id}
                  canPost={thread.data.channel.canPost}
                  canReact={!thread.data.channel.archived}
                  handlers={handlers}
                />
                <MessageReceipts receipts={receipts.get(view.data.id)} />
              </Fragment>
            ))}
          </ChatLog>
        )}
      </div>

      {thread.status === "ready" && (
        <div className="flex flex-col gap-2 border-t border-separator p-3 pb-[max(12px,env(safe-area-inset-bottom))] md:border-t-0 md:pt-0">
          <MessageComposer
            label="Reply in thread"
            draftKey={`thread:${rootId}`}
            members={members}
            viewerId={viewerId}
            disabled={!thread.data.channel.canPost}
            disabledReason={thread.data.channel.postRestriction}
            onSend={(text, attachments) => send(text, attachments)}
            onSendClip={(clip) => send("", [], clip.id)}
            onSendGif={(gif) => send("", [], undefined, gif)}
            onSendPoll={(poll) => send("", [], undefined, undefined, poll)}
            onEditLast={() => {
              const mine = [...thread.data.replies].reverse().find((r) => r.author?.id === viewerId && !r.deletedAt);
              if (mine) actions.setEditingId(mine.id);
            }}
            autoFocus
          />
          {thread.data.channel.canPost && thread.data.channel.kind !== "dm" && (
            <Checkbox
              label={`Also send to ${title}`}
              checked={alsoInChannel}
              onCheckedChange={setAlsoInChannel}
              className="text-[13px]"
            />
          )}
        </div>
      )}
      {actions.pickerElement}
    </aside>
  );
}
