"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown } from "lucide-react";
import type {
  ChannelDetail,
  ChannelSummary,
  ChatEvent,
  ChatAttachmentInput,
  ChatMessagePage,
  ChatMessageRecord,
  ChatPerson,
  ChatReplyTo,
  SendGifInput,
  SendPollInput,
  ChatSearchHit,
} from "@big-brain/types";
import { Button, TypingIndicator, shouldGroupMessages, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import {
  buildTimeline,
  channelTitle,
  mergeRecords,
  pendingToView,
  replyToOf,
  toViewMessage,
  withFreshReplies,
  type PendingMessage,
} from "../lib/chat-view";
import { placeReceipts, withRead, withoutSentOnceSeen } from "../lib/read-receipts";
import { ForwardDialog } from "./forward-dialog";
import { ReminderDialog } from "./reminder-dialog";
import { ScheduleDialog } from "./schedule-dialog";
import { ExportDialog } from "./export-dialog";
import { FilesDialog } from "./files-dialog";
import { GroupsDialog } from "./groups-dialog";
import { ArchiveChannelDialog } from "./archive-channel-dialog";
import { DeleteChannelDialog } from "./delete-channel-dialog";
import { routes } from "@/shared/nav/routes";
import { useVoice } from "@/modules/voice/components/voice-provider";
import { MembersDialog, PinnedDialog } from "./channel-dialogs";
import { ConversationHeader, type ConversationDialog } from "./conversation-header";
import { ConversationSearchBar, type SearchScope } from "./conversation-search-bar";
import { ConversationError, ConversationSkeleton } from "./conversation-states";
import { MessageComposer } from "./message-composer";
import { MessageHistory } from "./message-history";
import { type MessageHandlers } from "./message-row";
import { SearchResults } from "./search-results";
import { ThreadPane } from "./thread-pane";
import { useConversationEvents } from "./use-conversation-events";
import { useConversationScroll } from "./use-conversation-scroll";
import { useConversationSettings } from "./use-conversation-settings";
import { useCardFromMessage } from "./use-card-from-message";
import { useLiveClips } from "./use-live-clips";
import { useMessageActions } from "./use-message-actions";
import { useScheduleMeeting } from "./use-schedule-meeting";

export interface ConversationProps {
  channelId: string;
  viewer: ChatPerson;
  /** From the URL: an open thread and a message to jump to. */
  threadId: string | null;
  jumpTo: string | null;
  /** A reply to scroll to in the open thread. */
  threadFocus: string | null;
  onOpenThread: (rootId: string, focusMessageId?: string) => void;
  onCloseThread: () => void;
  /** The `m` parameter was used; drop it from the URL. */
  onJumped: () => void;
  /** Opens a search hit (it may be in another conversation). */
  onOpenHit: (hit: ChatSearchHit) => void;
  /** The viewer read this conversation, or changed its settings: refresh the list. */
  onSummary: (update: Partial<ChannelSummary> & { id: string }) => void;
  onRead: () => void;
  /** A Superadmin deleted this channel: leave it and load the list again. */
  onDeleted?: (channelId: string) => void;
}

/** The open conversation: header, the message log with history and live updates, the composer, and the thread. */
export function Conversation(props: ConversationProps) {
  const { channelId } = props;
  const detail = useResource(() => api.chat.channel(channelId), [channelId]);
  const page = useResource(() => api.chat.messages(channelId), [channelId]);

  if (detail.status === "error" || page.status === "error") {
    const error = detail.error ?? page.error;
    return (
      <ConversationError
        code={error?.code ?? "server_error"}
        message={error?.message ?? ""}
        onRetry={() => {
          detail.reload();
          page.reload();
        }}
      />
    );
  }
  if (detail.status === "loading" || page.status === "loading") return <ConversationSkeleton />;

  return (
    <ConversationReady
      {...props}
      detail={detail.data}
      setDetail={detail.setData}
      page={page.data}
      setPage={page.setData}
    />
  );
}

interface ReadyProps extends ConversationProps {
  detail: ChannelDetail;
  setDetail: (update: ChannelDetail | ((current: ChannelDetail) => ChannelDetail)) => void;
  page: ChatMessagePage;
  setPage: (update: ChatMessagePage | ((current: ChatMessagePage) => ChatMessagePage)) => void;
}

let clientSeq = 0;

function ConversationReady({
  channelId,
  viewer,
  threadId,
  jumpTo,
  threadFocus,
  onOpenThread,
  onCloseThread,
  onJumped,
  onOpenHit,
  onSummary,
  onRead,
  onDeleted,
  detail,
  setDetail,
  page,
  setPage,
}: ReadyProps) {
  const title = channelTitle(detail);
  const router = useRouter();
  const { snap, joinRoom, status: voiceStatus } = useVoice();
  // /huddle: a channel's voice room. DMs call from the header instead.
  const huddleAvailable = detail.kind !== "dm" && !detail.archived && !!voiceStatus?.configured;
  const startHuddle = () => {
    if (snap.roomId !== detail.id || snap.phase === "idle") void joinRoom(detail.id);
    router.push(routes.voice(detail.id), { scroll: false });
  };
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [replyingTo, setReplyingTo] = useState<ChatReplyTo | null>(null);
  const [forwarding, setForwarding] = useState<ChatMessageRecord | null>(null);
  const [noteReminder, setNoteReminder] = useState(false);
  const [reminding, setReminding] = useState<ChatMessageRecord | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [typing, setTyping] = useState<ChatPerson[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [scope, setScope] = useState<SearchScope>("here");
  const [dialog, setDialog] = useState<ConversationDialog | null>(null);
  const [lastReadAt] = useState(detail.lastReadAt);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const jumpTarget = useRef<string | null>(null);

  // ---------- Records ----------

  const upsert = useCallback(
    (record: ChatMessageRecord) => {
      setPage((p) => {
        const inLog = p.items.some((m) => m.id === record.id);
        if (!inLog && record.threadRootId && !record.alsoInChannel) return p;
        return { ...p, items: mergeRecords(p.items, [record]) };
      });
    },
    [setPage],
  );

  // After "Mark as unread" the open channel stays unread until the person leaves and comes back.
  const { toast } = useToast();
  const holdRead = useRef(false);
  // The viewer's saved messages, for the star in each message menu.
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let live = true;
    api.chat
      .savedIds()
      .then((ids) => live && setSavedIds(new Set(ids)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [channelId]);
  const markRead = useCallback(() => {
    if (holdRead.current) return;
    api.chat
      .markRead(channelId)
      .then(() => {
        onSummary({ id: channelId, unreadCount: 0, mentioned: false });
        onRead();
      })
      .catch(() => undefined);
  }, [channelId, onSummary, onRead]);

  const onLiveClip = useLiveClips(viewer.id);
  // Read receipts: the avatars under the last message each person has read.
  const onPersonRead = useCallback(
    (personId: string, at: string) =>
      setDetail((d) => {
        const reads = withRead(d.reads ?? [], personId, at);
        return reads === d.reads ? d : { ...d, reads };
      }),
    [setDetail],
  );
  /** After a dropped connection (a phone that slept): fetch the messages and read positions that were missed. */
  const onReconnected = useCallback(() => {
    Promise.all([api.chat.messages(channelId), api.chat.channel(channelId)])
      .then(([latest, fresh]) => {
        setPage((p) => {
          // Too much was missed to join up with what is loaded: start again from the newest page.
          const joins = latest.nextCursor === null || latest.items.some((m) => p.items.some((x) => x.id === m.id));
          return joins ? { ...p, items: mergeRecords(p.items, latest.items) } : latest;
        });
        setDetail((d) => ({ ...d, reads: fresh.reads }));
        if (stick.current && document.visibilityState === "visible") live.current.markRead();
      })
      .catch(() => undefined);
  }, [channelId, setPage, setDetail]);
  const callbacks = { markRead, upsert, viewerId: viewer.id, onLiveClip, onRead: onPersonRead, onReconnected };
  const live = useRef(callbacks);
  live.current = callbacks;
  const threadEvents = useRef<((event: ChatEvent) => void) | null>(null);

  useEffect(() => {
    live.current.markRead();
  }, []);

  const cardFromMessage = useCardFromMessage(detail, page.items);
  const meeting = useScheduleMeeting(detail, viewer.id);
  const actions = useMessageActions({
    channelId,
    viewerId: viewer.id,
    onCreateCard: cardFromMessage.onCreateCard,
    onRecord: upsert,
    onPinnedChange: (delta) => setDetail((d) => ({ ...d, pinnedCount: Math.max(0, d.pinnedCount + delta) })),
  });

  // ---------- Sending ----------

  const deliver = useCallback(
    (message: PendingMessage) => {
      api.chat
        .send(channelId, {
          text: message.text,
          attachments: message.attachments.map(({ name, sizeBytes, mimeType, width, height, file }) => ({ name, sizeBytes, mimeType, width, height, file })),
          clientId: message.clientId,
          clipId: message.clip?.id,
          gif: message.gif,
          poll: message.poll,
          secretTo: message.secretTo,
          ...(message.replyTo ? { replyToId: message.replyTo.id } : {}),
          ...(message.urgent ? { urgent: true } : {}),
        })
        .then((record) => {
          setPending((list) => list.filter((m) => m.clientId !== message.clientId));
          stick.current = true;
          upsert(record);
        })
        .catch(() => {
          setPending((list) => list.map((m) => (m.clientId === message.clientId ? { ...m, status: "failed" } : m)));
        });
    },
    [channelId, upsert],
  );

  /** Shows the message at once as Sending, posts it, and clears the reply it carried. */
  const post = (parts: Omit<PendingMessage, "clientId" | "createdAt" | "status">) => {
    const message: PendingMessage = {
      ...parts,
      ...(replyingTo ? { replyTo: replyingTo } : {}),
      clientId: `c${Date.now().toString(36)}${(clientSeq += 1)}`,
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    setReplyingTo(null);
    stick.current = true;
    setPending((list) => [...list, message]);
    deliver(message);
  };

  const send = (text: string, attachments: ChatAttachmentInput[], options?: { secretTo?: string[]; urgent?: boolean }) =>
    post({
      text,
      attachments: attachments.map((a, i) => ({ ...a, id: `file-${clientSeq + 1}-${i}` })),
      ...(options?.secretTo ? { secretTo: options.secretTo } : {}),
      ...(options?.urgent ? { urgent: true } : {}),
    });
  const sendClip = (clip: { id: string; title: string; durationMs: number }) => post({ text: "", attachments: [], clip });
  const sendGif = (gif: SendGifInput) => post({ text: "", attachments: [], gif });
  const sendPoll = (poll: SendPollInput) => post({ text: "", attachments: [], poll });

  const composerRef = useRef<HTMLDivElement>(null);
  const jumpRef = useRef<(messageId: string) => Promise<void>>(async () => undefined);
  const threadOpener = useRef<HTMLElement | null>(null);

  // When the thread closes, focus goes back to what opened it.
  useEffect(() => {
    if (threadId) return;
    const opener = threadOpener.current;
    threadOpener.current = null;
    if (opener?.isConnected) opener.focus();
  }, [threadId]);

  const handlers: MessageHandlers = useMemo(
    () => ({
      ...actions.handlers,
      onCancelEdit: () => {
        actions.handlers.onCancelEdit();
        window.requestAnimationFrame(() => composerRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus());
      },
      onSaveEdit: async (messageId: string, text: string) => {
        const ok = await actions.handlers.onSaveEdit(messageId, text);
        if (ok) window.requestAnimationFrame(() => composerRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus());
        return ok;
      },
      onReplyTo: (messageId: string) => {
        const record = page.items.find((m) => m.id === messageId);
        if (!record) return;
        setReplyingTo(replyToOf(record));
        // At once, so phones open the keyboard (they only do so inside the swipe or tap); again after a menu gives focus back.
        const focus = () => composerRef.current?.querySelector<HTMLElement>("textarea, [contenteditable]")?.focus();
        focus();
        window.requestAnimationFrame(focus);
      },
      onOpenReplyTo: (messageId: string) => void jumpRef.current(messageId),
      onToggleSaved: (messageId: string, saved: boolean) => {
        setSavedIds((ids) => {
          const next = new Set(ids);
          if (saved) next.add(messageId);
          else next.delete(messageId);
          return next;
        });
        api.chat
          .setSaved(messageId, saved)
          .then(() => toast({ title: saved ? "Saved. Find it under Saved in Chat." : "Removed from saved" }))
          .catch(() => {
            setSavedIds((ids) => {
              const next = new Set(ids);
              if (saved) next.delete(messageId);
              else next.add(messageId);
              return next;
            });
            toast({ title: "Could not update saved messages", description: "Try again in a moment.", tone: "danger" });
          });
      },
      onMarkUnread: (messageId: string) => {
        holdRead.current = true;
        api.chat
          .markUnread(messageId)
          .then(({ unreadCount }) => {
            onSummary({ id: channelId, unreadCount, mentioned: false });
            onRead();
            toast({ title: unreadCount === 1 ? "Marked as unread. 1 message unread." : `Marked as unread. ${unreadCount} messages unread.` });
          })
          .catch(() => {
            holdRead.current = false;
            toast({ title: "Could not mark as unread", description: "Try again in a moment.", tone: "danger" });
          });
      },
      onRemind: (messageId: string) => {
        const record = page.items.find((m) => m.id === messageId);
        if (record && !record.secretTo) setReminding(record);
      },
      onForward: (messageId: string) => {
        const record = page.items.find((m) => m.id === messageId);
        if (record && !record.secretTo) setForwarding(record);
      },
      onReply: (messageId: string) => {
        threadOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        onOpenThread(messageId);
      },
      onRetry: (clientId: string) => {
        const message = pending.find((m) => m.clientId === clientId);
        if (!message) return;
        setPending((list) => list.map((m) => (m.clientId === clientId ? { ...m, status: "sending" } : m)));
        deliver(message);
      },
      onDiscard: (clientId: string) => setPending((list) => list.filter((m) => m.clientId !== clientId)),
    }),
    [actions.handlers, onOpenThread, pending, deliver, page.items],
  );

  const editLast = () => {
    const mine = [...page.items]
      .reverse()
      .find((m) => m.author?.id === viewer.id && !m.deletedAt && m.kind === "message" && !m.media);
    if (!mine) return;
    actions.setEditingId(mine.id);
    jumpTarget.current = null;
    window.requestAnimationFrame(() =>
      scrollRef.current
        ?.querySelector(`[data-message-id="${CSS.escape(mine.id)}"]`)
        ?.scrollIntoView({ block: "nearest" }),
    );
  };

  // ---------- History and scrolling ----------

  const { olderState, atBottom, newBelow, setNewBelow, highlight, loadOlder, jump, onScroll, toLatest } = useConversationScroll({
    channelId,
    page,
    setPage,
    pending,
    typingCount: typing.length,
    jumpTo,
    onJumped,
    markRead,
    scrollRef,
    stick,
    jumpTarget,
  });

  jumpRef.current = jump;

  // ---------- Live events ----------

  useConversationEvents({ channelId, setPage, setTyping, setNewBelow, stick, live, thread: threadEvents });

  // ---------- Settings ----------

  const settings = useConversationSettings({
    channelId,
    detail,
    title,
    setDetail,
    setPage,
    onSummary,
    onArchivedChanged: () => setDialog(null),
  });

  // ---------- Layout ----------

  const author = useMemo(() => ({ ...viewer }), [viewer]);
  const reads = useMemo(() => detail.reads ?? [], [detail.reads]);
  const views = useMemo(
    () => withoutSentOnceSeen([...withFreshReplies(page.items).map((m) => toViewMessage(m, viewer.id)), ...pending.map((m) => pendingToView(m, author))], reads),
    [page.items, pending, viewer.id, author, reads],
  );
  const timeline = useMemo(
    () =>
      buildTimeline(views, {
        viewerId: viewer.id,
        lastReadAt,
        clearClutter: detail.clearClutter,
        expanded,
        group: shouldGroupMessages,
      }),
    [views, viewer.id, lastReadAt, detail.clearClutter, expanded],
  );

  const receipts = useMemo(
    () => placeReceipts(timeline.flatMap((e) => (e.type === "message" ? [e.message] : [])), reads, detail.members),
    [timeline, reads, detail.members],
  );

  const empty = views.length === 0;

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <section aria-labelledby="chat-conversation-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ConversationHeader
          detail={detail}
          searchOpen={searchOpen}
          onToggleSearch={() => {
            setSearchOpen((open) => !open);
            setQuery("");
            setTerm("");
            setScope("here");
          }}
          onOpenDialog={setDialog}
          onToggleMute={settings.toggleMute}
          onManageGroups={() => setGroupsOpen(true)}
          onSetNotifyLevel={settings.setNotifyLevel}
          onToggleClutter={settings.toggleClutter}
          onRestore={() => void settings.changeArchived(false)}
          onScheduleMeeting={meeting.onSchedule}
        />

        {searchOpen && (
          <ConversationSearchBar
            title={title}
            query={query}
            onQueryChange={setQuery}
            onSearch={setTerm}
            scope={scope}
            onScopeChange={setScope}
            onClose={() => setSearchOpen(false)}
          />
        )}

        <>
            <div className="relative min-h-0 flex-1">
              {searchOpen && (
                <div className="absolute inset-0 z-20 overflow-y-auto bg-bg">
                  <SearchResults
                    query={term}
                    channelId={scope === "here" ? channelId : null}
                    scopeLabel={scope === "here" ? title : "all your conversations"}
                    onOpen={(hit) => {
                      setSearchOpen(false);
                      if (hit.channel.id === channelId && !hit.message.threadRootId) void jump(hit.message.id);
                      else if (hit.channel.id === channelId && hit.message.threadRootId) onOpenThread(hit.message.threadRootId, hit.message.id);
                      else onOpenHit(hit);
                    }}
                  />
                </div>
              )}
              <div
                ref={scrollRef}
                onScroll={onScroll}
                tabIndex={0}
                role="region"
                aria-label={`Message history of ${title}`}
                className="h-full overflow-y-auto overflow-x-hidden overscroll-contain pt-2 pb-3 outline-none focus-visible:shadow-focus"
              >
                <MessageHistory
                  detail={detail}
                  title={title}
                  hasOlder={Boolean(page.nextCursor)}
                  olderState={olderState}
                  onLoadOlder={() => void loadOlder()}
                  empty={empty}
                  timeline={timeline}
                  onToggleClutter={(key) =>
                    setExpanded((set) => {
                      const next = new Set(set);
                      if (next.has(key)) next.delete(key);
                      else next.add(key);
                      return next;
                    })
                  }
                  viewerId={viewer.id}
                  editingId={actions.editingId}
                  highlight={highlight}
                  savedIds={savedIds}
                  handlers={handlers}
                  receipts={receipts}
                />
              </div>

              {!atBottom && !empty && (
                <Button
                  size="sm"
                  variant={newBelow > 0 ? "default" : "secondary"}
                  icon={ArrowDown}
                  onClick={toLatest}
                  className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 shadow-menu"
                >
                  {newBelow > 0 ? `${newBelow} new ${newBelow === 1 ? "message" : "messages"}` : "Jump to latest"}
                </Button>
              )}
            </div>

            <TypingIndicator names={typing.map((p) => p.handle)} className="px-4 md:px-5" />
            <div ref={composerRef} className="px-3 pb-3 md:px-4 md:pb-4">
              <MessageComposer
                label={detail.kind === "dm" ? `Message ${detail.name}` : `Message ${title}`}
                draftKey={channelId}
                members={detail.members}
                viewerId={viewer.id}
                disabled={!detail.canPost}
                disabledReason={detail.postRestriction}
                onSend={send}
                replyingTo={replyingTo ? { name: replyingTo.authorId === viewer.id ? "yourself" : replyingTo.authorName, text: replyingTo.text } : null}
                onCancelReply={() => setReplyingTo(null)}
                allowSecret={detail.kind !== "dm"}
                onSendClip={sendClip}
                onSendGif={sendGif}
                onSendPoll={sendPoll}
                onSchedule={() => setScheduling(true)}
                onGroups={() => setGroupsOpen(true)}
                onHuddle={huddleAvailable ? startHuddle : undefined}
                onRemind={() => setNoteReminder(true)}
                onMeeting={meeting.onSchedule}
                onCard={cardFromMessage.onNewCard}
                onEditLast={editLast}
                autoFocus={!threadId}
              />
            </div>
        </>
      </section>

      {threadId && (
        <ThreadPane
          key={threadId}
          rootId={threadId}
          channelId={channelId}
          viewerId={viewer.id}
          members={detail.members}
          focusMessageId={threadFocus}
          onClose={onCloseThread}
          onChannelRecord={upsert}
          events={threadEvents}
        />
      )}

      {actions.pickerElement}
      {cardFromMessage.dialog}
      {meeting.sheet}
      <ForwardDialog record={forwarding} onClose={() => setForwarding(null)} />
      <ReminderDialog record={reminding} note={noteReminder} onClose={() => { setReminding(null); setNoteReminder(false); }} />
      <GroupsDialog open={groupsOpen} onClose={() => setGroupsOpen(false)} />
      <ScheduleDialog open={scheduling} channelId={channelId} channelName={title} onClose={() => setScheduling(false)} />
      <MembersDialog open={dialog === "members"} onClose={() => setDialog(null)} title={title} members={detail.members} />
      <ArchiveChannelDialog
        open={dialog === "archive"}
        onClose={() => setDialog(null)}
        title={title}
        memberCount={detail.memberCount}
        archiving={settings.archiving}
        onArchive={() => void settings.changeArchived(true)}
      />
      {dialog === "delete" ? (
        <DeleteChannelDialog
          title={title}
          confirmName={detail.name}
          onClose={() => setDialog(null)}
          onDelete={() => api.chat.deleteChannel(channelId).then(() => onDeleted?.(channelId))}
        />
      ) : null}
      <ExportDialog open={dialog === "export"} onClose={() => setDialog(null)} channelId={channelId} title={title} />
      <FilesDialog open={dialog === "files"} onClose={() => setDialog(null)} channelId={channelId} title={title} onJump={(id) => void jump(id)} />
      <PinnedDialog
        open={dialog === "pinned"}
        onClose={() => setDialog(null)}
        channelId={channelId}
        title={title}
        onJump={(id) => void jump(id)}
      />
    </div>
  );
}
