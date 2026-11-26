"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import type { ChatMessagePage } from "@big-brain/types";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { mergeRecords, type PendingMessage } from "../lib/chat-view";

const BOTTOM_SLACK = 48;

interface ConversationScrollOptions {
  channelId: string;
  page: ChatMessagePage;
  setPage: (update: ChatMessagePage | ((current: ChatMessagePage) => ChatMessagePage)) => void;
  pending: PendingMessage[];
  typingCount: number;
  /** From the URL: a message to jump to. */
  jumpTo: string | null;
  onJumped: () => void;
  markRead: () => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Whether the log is following the newest message. */
  stick: MutableRefObject<boolean>;
  /** A message to scroll into view after the next render. */
  jumpTarget: MutableRefObject<string | null>;
}

/** History and scrolling for the message log: older pages, jumping to a message, following the newest one, and "Jump to latest". */
export function useConversationScroll({
  channelId,
  page,
  setPage,
  pending,
  typingCount,
  jumpTo,
  onJumped,
  markRead,
  scrollRef,
  stick,
  jumpTarget,
}: ConversationScrollOptions) {
  const { toast } = useToast();
  const [olderState, setOlderState] = useState<"idle" | "busy" | "error">("idle");
  const [atBottom, setAtBottom] = useState(true);
  const [newBelow, setNewBelow] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [jumpSeq, setJumpSeq] = useState(0);

  const prependAnchor = useRef<{ height: number; top: number } | null>(null);
  const firstLayout = useRef(true);
  const pageRef = useRef(page);
  pageRef.current = page;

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
    // scrollRef is a stable ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    // jumpTarget is a stable ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    // The refs are stable; run when the log's content changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.items, pending, typingCount, jumpTo, jumpSeq]);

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
    // Reattach when the log appears or empties.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  return { olderState, atBottom, newBelow, setNewBelow, highlight, loadOlder, jump, onScroll, toLatest };
}
