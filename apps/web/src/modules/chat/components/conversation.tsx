"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  Archive,
  ArchiveRestore,
  BellOff,
  CircleAlert,
  Ellipsis,
  Hash,
  Lock,
  MessageSquare,
  Pin,
  RotateCcw,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type {
  ChannelDetail,
  ChannelSummary,
  ChatAttachmentInput,
  ChatEvent,
  ChatMessagePage,
  ChatMessageRecord,
  ChatPerson,
  ChatSearchHit,
} from "@big-brain/types";
import {
  Button,
  ChatDayDivider,
  ChatLog,
  ClutterLine,
  EmptyState,
  IconButton,
  LoadingRegion,
  Menu,
  Modal,
  SearchField,
  SegmentedControl,
  Skeleton,
  SkeletonText,
  Spinner,
  TypingIndicator,
  shouldGroupMessages,
  useToast,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import {
  buildTimeline,
  channelTitle,
  chatHref,
  clutterLabel,
  mergeRecords,
  pendingToView,
  toViewMessage,
  type PendingMessage,
} from "../lib/chat-view";
import { MembersDialog, PinnedDialog } from "./channel-dialogs";
import { MessageComposer } from "./message-composer";
import { MessageRow, type MessageHandlers } from "./message-row";
import { SearchResults } from "./search-results";
import { ThreadPane } from "./thread-pane";
import { useMessageActions } from "./use-message-actions";
import { VoiceHeaderButtons } from "@/modules/voice/components/room-presence";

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
}

const BOTTOM_SLACK = 48;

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
  detail,
  setDetail,
  page,
  setPage,
}: ReadyProps) {
  const { toast } = useToast();
  const router = useRouter();
  const { can } = useViewer();
  // Admins and Superadmins manage every project (the project page still checks).
  const canManageProjects = can("admin");
  const title = channelTitle(detail);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [typing, setTyping] = useState<ChatPerson[]>([]);
  const [olderState, setOlderState] = useState<"idle" | "busy" | "error">("idle");
  const [atBottom, setAtBottom] = useState(true);
  const [newBelow, setNewBelow] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [highlight, setHighlight] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [scope, setScope] = useState<"here" | "all">("here");
  const [dialog, setDialog] = useState<"members" | "pinned" | "archive" | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [lastReadAt] = useState(detail.lastReadAt);
  const [jumpSeq, setJumpSeq] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const prependAnchor = useRef<{ height: number; top: number } | null>(null);
  const jumpTarget = useRef<string | null>(null);
  const firstLayout = useRef(true);
  const pageRef = useRef(page);
  pageRef.current = page;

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

  const markRead = useCallback(() => {
    api.chat
      .markRead(channelId)
      .then(() => {
        onSummary({ id: channelId, unreadCount: 0, mentioned: false });
        onRead();
      })
      .catch(() => undefined);
  }, [channelId, onSummary, onRead]);

  const live = useRef({ markRead, upsert, viewerId: viewer.id });
  live.current = { markRead, upsert, viewerId: viewer.id };

  useEffect(() => {
    live.current.markRead();
  }, []);

  const actions = useMessageActions({
    channelId,
    viewerId: viewer.id,
    onRecord: upsert,
    onPinnedChange: (delta) => setDetail((d) => ({ ...d, pinnedCount: Math.max(0, d.pinnedCount + delta) })),
  });

  // ---------- Sending ----------

  const deliver = useCallback(
    (message: PendingMessage) => {
      api.chat
        .send(channelId, {
          text: message.text,
          attachments: message.attachments.map(({ name, sizeBytes, mimeType, file }) => ({ name, sizeBytes, mimeType, file })),
          clientId: message.clientId,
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

  const send = (text: string, attachments: ChatAttachmentInput[]) => {
    const clientId = `c${Date.now().toString(36)}${(clientSeq += 1)}`;
    const message: PendingMessage = {
      clientId,
      text,
      attachments: attachments.map((a, i) => ({ ...a, id: `${clientId}-${i}` })),
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    stick.current = true;
    setPending((list) => [...list, message]);
    deliver(message);
  };

  const composerRef = useRef<HTMLDivElement>(null);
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
    [actions.handlers, onOpenThread, pending, deliver],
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

  const loadOlder = useCallback(async () => {
    const cursor = pageRef.current.nextCursor;
    if (!cursor || olderState === "busy") return;
    setOlderState("busy");
    try {
      const older = await api.chat.messages(channelId, { before: cursor });
      const el = scrollRef.current;
      if (el) prependAnchor.current = { height: el.scrollHeight, top: el.scrollTop };
      setPage((p) => ({ items: mergeRecords(older.items, p.items), nextCursor: older.nextCursor }));
      setOlderState("idle");
    } catch {
      setOlderState("error");
    }
  }, [channelId, olderState, setPage]);

  const jump = useCallback(
    async (messageId: string) => {
      let { items, nextCursor } = pageRef.current;
      for (let i = 0; i < 10 && !items.some((m) => m.id === messageId) && nextCursor; i += 1) {
        try {
          const older = await api.chat.messages(channelId, { before: nextCursor });
          items = mergeRecords(older.items, items);
          nextCursor = older.nextCursor;
        } catch {
          break;
        }
      }
      if (!items.some((m) => m.id === messageId)) {
        toast({ tone: "attention", title: "Could not find that message", description: "It may have been deleted, or it is in a thread." });
        return;
      }
      jumpTarget.current = messageId;
      setHighlight(messageId);
      setPage({ items, nextCursor });
      setJumpSeq((n) => n + 1);
    },
    [channelId, setPage, toast],
  );

  useEffect(() => {
    if (!highlight) return;
    const timer = window.setTimeout(() => setHighlight(null), 2500);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  useEffect(() => {
    if (!jumpTo) return;
    void jump(jumpTo).then(onJumped);
    // Only when the URL asks for a message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (prependAnchor.current) {
      el.scrollTop = el.scrollHeight - prependAnchor.current.height + prependAnchor.current.top;
      prependAnchor.current = null;
      return;
    }
    if (jumpTarget.current) {
      const target = el.querySelector(`[data-message-id="${CSS.escape(jumpTarget.current)}"]`);
      if (target) {
        target.scrollIntoView({ block: "center" });
        jumpTarget.current = null;
        return;
      }
    }
    if (firstLayout.current) {
      firstLayout.current = false;
      if (jumpTo) return;
      const line = el.querySelector<HTMLElement>("[data-new-line]");
      if (line && line.offsetTop > el.clientHeight / 2) {
        el.scrollTop = line.offsetTop - 24;
        stick.current = false;
        setAtBottom(false);
      } else {
        el.scrollTop = el.scrollHeight;
      }
      return;
    }
    if (stick.current) el.scrollTop = el.scrollHeight;
  }, [page.items, pending, typing.length, jumpTo, jumpSeq]);

  // Keep the newest message in view when the log changes size (a thread opens, the window narrows).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (stick.current && !jumpTarget.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    const log = el.querySelector('[role="log"]');
    if (log) observer.observe(log);
    return () => observer.disconnect();
  }, [page.items.length + pending.length === 0]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLACK;
    stick.current = bottom;
    if (bottom !== atBottom) setAtBottom(bottom);
    if (bottom && newBelow > 0) {
      setNewBelow(0);
      markRead();
    }
    if (el.scrollTop < 160 && pageRef.current.nextCursor && olderState === "idle") void loadOlder();
  };

  const toLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    stick.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setNewBelow(0);
    setAtBottom(true);
    markRead();
  };

  // ---------- Live events ----------

  useEffect(() => {
    const timers = new Map<string, number>();
    const stop = api.chat.subscribe(channelId, (event: ChatEvent) => {
      if (event.type === "typing") {
        const { person } = event;
        window.clearTimeout(timers.get(person.id));
        setTyping((list) => (event.typing ? [...list.filter((p) => p.id !== person.id), person] : list.filter((p) => p.id !== person.id)));
        if (event.typing) {
          timers.set(
            person.id,
            window.setTimeout(() => setTyping((list) => list.filter((p) => p.id !== person.id)), 8000),
          );
        }
        return;
      }
      const record = event.message;
      if (record.threadRootId && !record.alsoInChannel) {
        setPage((p) => ({
          ...p,
          items: p.items.map((m) =>
            m.id === record.threadRootId ? { ...m, replyCount: m.replyCount + 1, lastReplyAt: record.createdAt } : m,
          ),
        }));
        return;
      }
      live.current.upsert(record);
      if (event.type === "message" && record.author?.id !== live.current.viewerId) {
        if (stick.current && document.visibilityState === "visible") live.current.markRead();
        else setNewBelow((n) => n + 1);
      }
    });
    return () => {
      stop();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [channelId, setPage]);

  // ---------- Settings ----------

  const toggleMute = () => {
    const muted = !detail.muted;
    api.chat
      .mute(channelId, muted)
      .then((summary) => {
        setDetail((d) => ({ ...d, muted: summary.muted }));
        onSummary({ id: channelId, muted: summary.muted });
        toast({
          title: muted ? `${title} muted` : `${title} unmuted`,
          description: muted ? "No badge or push for new messages here." : undefined,
          onUndo: () => {
            api.chat
              .mute(channelId, !muted)
              .then((s) => {
                setDetail((d) => ({ ...d, muted: s.muted }));
                onSummary({ id: channelId, muted: s.muted });
              })
              .catch(() => undefined);
          },
        });
      })
      .catch((e: unknown) => toast({ tone: "danger", title: "Could not change notifications", description: e instanceof Error ? e.message : undefined }));
  };

  const toggleClutter = () => {
    const on = !detail.clearClutter;
    api.chat
      .clearClutter(channelId, on)
      .then((r) => {
        setDetail((d) => ({ ...d, clearClutter: r.clearClutter }));
        toast({
          title: on ? "Clear clutter is on" : "Clear clutter is off",
          description: on ? "Join notices, bot posts, GIFs, sounds and emoji-only messages are hidden for you here." : undefined,
        });
      })
      .catch((e: unknown) => toast({ tone: "danger", title: "Could not change Clear clutter", description: e instanceof Error ? e.message : undefined }));
  };

  /** Superadmins: archive (read-only, nothing deleted) or restore a company or private channel. */
  const applyArchived = (summary: ChannelSummary) => {
    const update = { archived: summary.archived, canPost: summary.canPost, postRestriction: summary.postRestriction };
    setDetail((d) => ({ ...d, ...update }));
    onSummary({ id: channelId, ...update });
    // The change leaves a system line ("Tanvir Hasan archived #random") as the newest message.
    api.chat
      .messages(channelId)
      .then((latest) => setPage((p) => ({ ...p, items: mergeRecords(p.items, latest.items) })))
      .catch(() => undefined);
  };

  const changeArchived = async (archived: boolean) => {
    setArchiving(true);
    try {
      applyArchived(await api.chat.setArchived(channelId, archived));
      setDialog(null);
      toast({
        title: archived ? `${title} archived` : `${title} restored`,
        description: archived ? "It is read-only now. Nothing was deleted, and it stays in search." : "Members can post here again.",
        onUndo: () => {
          api.chat
            .setArchived(channelId, !archived)
            .then(applyArchived)
            .catch((e: unknown) => toast({ tone: "danger", title: "Could not undo", description: e instanceof Error ? e.message : undefined }));
        },
      });
    } catch (e) {
      toast({ tone: "danger", title: archived ? "Channel not archived" : "Channel not restored", description: e instanceof Error ? e.message : undefined });
    } finally {
      setArchiving(false);
    }
  };

  // ---------- Layout ----------

  const author = useMemo(() => ({ ...viewer }), [viewer]);
  const views = useMemo(
    () => [...page.items.map((m) => toViewMessage(m, viewer.id)), ...pending.map((m) => pendingToView(m, author))],
    [page.items, pending, viewer.id, author],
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

  const empty = views.length === 0;
  const TitleIcon = detail.kind === "private" ? Lock : detail.kind === "dm" ? MessageSquare : Hash;
  const subtitle =
    detail.kind === "dm"
      ? detail.people.map((p) => `${p.handle} is ${p.presence}`).join(", ")
      : (detail.topic ?? `${detail.memberCount} members`);

  const moreItems = [
    { id: "members", label: `Members (${detail.memberCount})`, icon: Users, onSelect: () => setDialog("members") },
    { id: "pinned", label: `Pinned messages (${detail.pinnedCount})`, icon: Pin, onSelect: () => setDialog("pinned") },
    { kind: "separator" as const, id: "sep" },
    {
      kind: "checkbox" as const,
      id: "clutter",
      label: "Clear clutter",
      description: "Hide join notices, bots, GIFs and emoji-only messages",
      icon: Sparkles,
      checked: detail.clearClutter,
      onSelect: toggleClutter,
    },
    // A project channel archives with its project: point people who can do that to the project's Settings.
    ...(detail.kind === "project" && detail.projectId && canManageProjects && !detail.archived
      ? [
          { kind: "separator" as const, id: "sep-archive" },
          {
            id: "archive-project",
            label: "Archive with the project",
            description: "Opens the project's Settings",
            icon: Archive,
            onSelect: () => router.push(`${routes.project(detail.projectId as string)}&tab=settings`),
          },
        ]
      : []),
    ...(detail.canArchive
      ? [
          { kind: "separator" as const, id: "sep-archive" },
          detail.archived
            ? { id: "restore", label: "Restore channel", description: "Members can post again", icon: ArchiveRestore, onSelect: () => void changeArchived(false) }
            : { id: "archive", label: "Archive channel", description: "Read-only; nothing is deleted", icon: Archive, danger: true, onSelect: () => setDialog("archive") },
        ]
      : []),
  ];

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <section aria-labelledby="chat-conversation-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 items-center gap-1 border-b border-separator px-2 py-2 sm:gap-2 md:px-4">
          <Link
            href={chatHref(null)}
            className="bb-btn bb-btn--icon bb-btn--ghost md:hidden"
            aria-label="Back to conversations"
            title="Back to conversations"
          >
            <ArrowLeft className="bb-ico" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h2 id="chat-conversation-title" className="bb-section m-0 flex min-w-0 items-center gap-1.5 text-[15px]">
              <TitleIcon className="bb-ico shrink-0 text-text-muted" aria-hidden />
              <span className="truncate">{detail.name}</span>
              {detail.kind === "private" && <span className="bb-sr">, private channel</span>}
              {detail.archived && (
                <span className="bb-tag bb-tag--neutral shrink-0">
                  <Archive className="bb-ico" aria-hidden />
                  Archived
                </span>
              )}
            </h2>
            <p className="bb-muted m-0 truncate text-[12px]" title={subtitle}>
              {subtitle}
            </p>
          </div>
          <VoiceHeaderButtons conversationId={detail.id} kind={detail.kind} archived={detail.archived} />
          <Button
            size="sm"
            variant="ghost"
            icon={Users}
            className="hidden sm:inline-flex"
            aria-label={`Members, ${detail.memberCount}`}
            onClick={() => setDialog("members")}
          >
            {detail.memberCount}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Pin}
            className="hidden sm:inline-flex"
            aria-label={`Pinned messages, ${detail.pinnedCount}`}
            onClick={() => setDialog("pinned")}
          >
            {detail.pinnedCount}
          </Button>
          <IconButton
            label={detail.muted ? "Unmute conversation" : "Mute conversation"}
            icon={BellOff}
            pressed={detail.muted}
            onClick={toggleMute}
          />
          <IconButton
            label="Search in this conversation"
            icon={Search}
            pressed={searchOpen}
            onClick={() => {
              setSearchOpen((open) => !open);
              setQuery("");
              setTerm("");
              setScope("here");
            }}
          />
          <Menu
            label="Conversation options"
            align="end"
            items={moreItems}
            trigger={<IconButton label="Conversation options" icon={Ellipsis} />}
          />
        </header>

        {searchOpen && (
          <div className="flex flex-wrap items-center gap-2 border-b border-separator px-3 py-2 md:px-4">
            <SearchField
              label={scope === "here" ? `Search ${title}` : "Search all conversations"}
              placeholder={scope === "here" ? `Search ${title}` : "Search all conversations"}
              value={query}
              onValueChange={setQuery}
              onSearch={setTerm}
              autoFocus
              className="min-w-0 flex-1 basis-56"
              onKeyDown={(e) => {
                if (e.key === "Escape" && !query) {
                  e.preventDefault();
                  setSearchOpen(false);
                }
              }}
            />
            <SegmentedControl
              label="Where to search"
              value={scope}
              onValueChange={setScope}
              options={[
                { value: "here", label: "Here" },
                { value: "all", label: "Everywhere" },
              ]}
            />
            <IconButton label="Close search" icon={X} onClick={() => setSearchOpen(false)} />
          </div>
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
                className="h-full overflow-y-auto overscroll-contain pt-2 pb-3 outline-none focus-visible:shadow-focus standard:pb-16"
              >
                {page.nextCursor ? (
                  <div className="flex min-h-12 items-center justify-center py-2">
                    {olderState === "busy" ? (
                      <Spinner label="Loading older messages" />
                    ) : olderState === "error" ? (
                      <span className="flex flex-wrap items-center justify-center gap-2 text-[13px] text-danger">
                        <CircleAlert className="bb-ico" aria-hidden />
                        <span role="alert">Could not load older messages.</span>
                        <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void loadOlder()}>
                          Retry
                        </Button>
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => void loadOlder()}>
                        Load older messages
                      </Button>
                    )}
                  </div>
                ) : (
                  !empty && <ChannelStart detail={detail} title={title} />
                )}

                {empty ? (
                  <EmptyState icon={MessageSquare} title={detail.kind === "dm" ? `Say hello to ${detail.people[0]?.handle ?? detail.name}` : `Say hello in ${title}`} headingLevel={3} className="mx-auto mt-10 max-w-md">
                    {detail.kind === "dm"
                      ? "This is the start of your conversation. Only the people in it can read it."
                      : `This is the start of ${title}. Its ${detail.memberCount} members will see what you post.`}
                  </EmptyState>
                ) : (
                  <ChatLog label={`Messages in ${title}`}>
                    {timeline.map((entry) => {
                      if (entry.type === "day") return <ChatDayDivider key={entry.key} date={entry.date} />;
                      if (entry.type === "new")
                        return (
                          <div
                            key={entry.key}
                            data-new-line=""
                            className="bb-daydivider text-accent-text before:bg-accent after:bg-accent"
                            role="separator"
                            aria-label="New messages"
                          >
                            <span className="bb-label text-accent-text">New messages</span>
                          </div>
                        );
                      if (entry.type === "clutter")
                        return (
                          <ClutterLine
                            key={entry.key}
                            label={clutterLabel(entry.count)}
                            expanded={entry.expanded}
                            onToggle={() =>
                              setExpanded((set) => {
                                const next = new Set(set);
                                if (next.has(entry.key)) next.delete(entry.key);
                                else next.add(entry.key);
                                return next;
                              })
                            }
                          />
                        );
                      return (
                        <MessageRow
                          key={entry.key}
                          message={entry.message}
                          grouped={entry.grouped}
                          viewerId={viewer.id}
                          editing={actions.editingId === entry.message.data.id}
                          highlighted={highlight === entry.message.data.id}
                          canPost={detail.canPost}
                          canReact={!detail.archived}
                          handlers={handlers}
                        />
                      );
                    })}
                  </ChatLog>
                )}
              </div>

              {!atBottom && !empty && (
                <Button
                  size="sm"
                  variant={newBelow > 0 ? "default" : "secondary"}
                  icon={ArrowDown}
                  onClick={toLatest}
                  className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 shadow-menu standard:bottom-14"
                >
                  {newBelow > 0 ? `${newBelow} new ${newBelow === 1 ? "message" : "messages"}` : "Jump to latest"}
                </Button>
              )}
            </div>

            {/* Standard floats the typing line and the composer capsule over the bottom of the history. */}
            <TypingIndicator
              names={typing.map((p) => p.handle)}
              className="px-4 md:px-5 standard:pointer-events-none standard:relative standard:z-10 standard:-mt-12"
            />
            <div ref={composerRef} className="px-3 pb-3 md:px-4 md:pb-4 standard:relative standard:z-10">
              <MessageComposer
                label={detail.kind === "dm" ? `Message ${detail.name}` : `Message ${title}`}
                draftKey={channelId}
                members={detail.members}
                viewerId={viewer.id}
                disabled={!detail.canPost}
                disabledReason={detail.postRestriction}
                onSend={send}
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
        />
      )}

      {actions.pickerElement}
      <MembersDialog open={dialog === "members"} onClose={() => setDialog(null)} title={title} members={detail.members} />
      <Modal
        open={dialog === "archive"}
        onClose={() => setDialog(null)}
        title={`Archive ${title}?`}
        icon={Archive}
        iconTone="danger"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button variant="danger" icon={Archive} busy={archiving} busyLabel="Archiving..." onClick={() => void changeArchived(true)}>
              Archive channel
            </Button>
          </>
        }
      >
        <p className="m-0">
          Nobody can post, react or pin in {title} after this. Its {detail.memberCount} members can still read it, and its messages stay in search. Nothing is
          deleted, and you can restore it from this menu at any time.
        </p>
      </Modal>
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

function ChannelStart({ detail, title }: { detail: ChannelDetail; title: string }) {
  return (
    <div className="flex flex-col gap-1 px-5 pt-4 pb-2">
      <p className="bb-section m-0 text-[15px]">{detail.kind === "dm" ? `Start of your conversation with ${detail.name}` : `Start of ${title}`}</p>
      {detail.topic && <p className="bb-muted m-0 text-[13px]">{detail.topic}</p>}
    </div>
  );
}

function ConversationSkeleton() {
  return (
    <LoadingRegion label="Loading conversation" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-14 items-center gap-3 border-b border-separator px-4">
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton width={160} height={16} />
          <Skeleton width="45%" height={12} />
        </div>
        <Skeleton shape="tile" width={30} />
        <Skeleton shape="tile" width={30} />
      </div>
      <div className="flex flex-1 flex-col justify-end gap-5 overflow-hidden px-5 pb-4">
        {["70%", "45%", "85%", "60%", "50%"].map((w, i) => (
          <div key={i} className="flex gap-3">
            <Skeleton shape="avatar" width={32} />
            <SkeletonText lines={["30%", w]} className="flex-1" />
          </div>
        ))}
      </div>
      <div className="px-4 pb-4">
        <Skeleton shape="block" height={92} />
      </div>
    </LoadingRegion>
  );
}

function ConversationError({ code, message, onRetry }: { code: string; message: string; onRetry: () => void }) {
  const forbidden = code === "forbidden";
  const missing = code === "not_found";
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-h-14 items-center border-b border-separator px-2 md:hidden">
        <Link href={chatHref(null)} className="bb-btn bb-btn--ghost bb-btn--sm">
          <ArrowLeft className="bb-ico" aria-hidden />
          Conversations
        </Link>
      </div>
      <div className="flex flex-1 items-start justify-center p-4 pt-10">
        <EmptyState
          alert
          icon={forbidden ? Lock : CircleAlert}
          title={
            forbidden
              ? "You are not in this conversation"
              : missing
                ? "This conversation was not found"
                : "Could not load this conversation"
          }
          headingLevel={2}
          panel
          className={forbidden || missing ? "w-full max-w-lg" : "bb-empty--danger w-full max-w-lg"}
          action={
            forbidden || missing ? (
              <Link href={chatHref(null)} className="bb-btn bb-btn--secondary">
                Back to your conversations
              </Link>
            ) : (
              <Button icon={RotateCcw} onClick={onRetry}>
                Retry
              </Button>
            )
          }
        >
          {forbidden
            ? "Private channels and direct messages are open only to their members. Ask someone in it to add you."
            : message}
        </EmptyState>
      </div>
    </div>
  );
}
