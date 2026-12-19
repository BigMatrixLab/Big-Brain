"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { MessageSquare, SendHorizontal, X } from "lucide-react";
import { formatTime } from "@big-brain/shared";
import type { VoiceChatMessage } from "@big-brain/types";
import { Avatar, Button, EmptyState, IconButton, cx } from "@big-brain/ui";
import type { VoiceEngine } from "../lib/engine";
import { linkify } from "../lib/linkify";

const MAX_CHARS = 500;
/** Messages from the same person this close together share one name line. */
const GROUP_MS = 5 * 60_000;

/** The voice channel's chat, from the engine's own store (so speaking changes never re-render it). */
export function useVoiceChat(engine: VoiceEngine): VoiceChatMessage[] {
  return useSyncExternalStore(engine.subscribeChat, engine.getChat, engine.getChat);
}

const MessageList = memo(function MessageList({ messages, myId }: { messages: VoiceChatMessage[]; myId: string }) {
  const listRef = useRef<HTMLOListElement>(null);
  const atBottom = useRef(true);
  const last = messages.at(-1);
  // Follow new messages while the reader is at the bottom, and always after their own.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && (atBottom.current || last?.userId === myId)) el.scrollTop = el.scrollHeight;
  }, [messages.length, last?.userId, myId]);

  if (messages.length === 0) {
    return (
      <div className="bb-vc-chat__empty">
        <EmptyState icon={MessageSquare} title="No messages yet" headingLevel={3}>
          Share a link or a note with the people in the call.
        </EmptyState>
      </div>
    );
  }
  return (
    <ol
      ref={listRef}
      className="bb-vc-chat__list"
      aria-label="Messages in this call"
      aria-live="polite"
      onScroll={(e) => {
        const el = e.currentTarget;
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
    >
      {messages.map((m, i) => {
        const prev = messages[i - 1];
        const next = messages[i + 1];
        const near = (a: VoiceChatMessage | undefined, b: VoiceChatMessage | undefined) => !!a && !!b && a.userId === b.userId && Math.abs(Date.parse(b.at) - Date.parse(a.at)) < GROUP_MS;
        // A run of messages from one person within five minutes: one name and avatar on top, the time under the last.
        const cont = near(prev, m);
        const last = !near(m, next);
        const mine = m.userId === myId;
        return (
          <li key={m.id} className={cx("bb-vc-chat__msg", mine ? "is-mine" : "is-theirs", cont && "is-cont", last && "is-last")}>
            {/* Their avatar beside their name, on the first message of a run. */}
            {mine ? null : <span className="bb-vc-chat__side" aria-hidden>{cont ? null : <Avatar name={m.name} src={m.avatarUrl} size="sm" />}</span>}
            <div className="bb-vc-chat__body">
              {cont || mine ? null : <p className="bb-vc-chat__name">{m.name}</p>}
              <p className="bb-vc-chat__bubble">
                <span className="bb-sr">{mine ? "You: " : `${m.name}: `}</span>
                {linkify(m.text).map((part, n) =>
                  part.href ? (
                    <a key={n} href={part.href} target="_blank" rel="noopener noreferrer">
                      {part.text}
                      <span className="bb-sr"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    part.text
                  ),
                )}
              </p>
              {last ? (
                <time className="bb-vc-chat__time" dateTime={m.at}>
                  {formatTime(m.at)}
                </time>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
});

export interface VoiceChatPanelProps {
  engine: VoiceEngine;
  myId: string;
  /** The room socket is up; messages can be sent. */
  connected: boolean;
  /** Phones and tablets: back to the call. */
  onClose: () => void;
}

/**
 * The chat inside a voice channel, beside the call (Discord style). Only people in the call see it,
 * and it is deleted when the call ends: nothing is kept.
 */
export function VoiceChatPanel({ engine, myId, connected, onClose }: VoiceChatPanelProps) {
  const messages = useVoiceChat(engine);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const send = () => {
    if (engine.sendChat(text)) {
      setText("");
      inputRef.current?.focus();
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };
  const left = MAX_CHARS - text.length;
  return (
    <aside className="bb-vc-chat" aria-label="Chat in this call">
      <div className="bb-vc-chat__head">
        <div className="min-w-0">
          <h2 className="bb-vc-chat__title">Chat</h2>
          <p className="bb-vc-chat__note">Only people in the call see this. It is deleted when the call ends.</p>
        </div>
        <IconButton className="bb-vc-chat__close" label="Close chat" tooltip="Close chat" icon={X} onClick={onClose} />
      </div>
      <MessageList messages={messages} myId={myId} />
      <form
        className="bb-vc-chat__form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <label className="bb-sr" htmlFor="vc-chat-input">
          Message the call
        </label>
        <textarea
          id="vc-chat-input"
          ref={inputRef}
          className="bb-vc-chat__input"
          rows={1}
          maxLength={MAX_CHARS}
          placeholder={connected ? "Message the call" : "Reconnecting..."}
          disabled={!connected}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <Button variant="solid" icon={SendHorizontal} disabled={!connected || !text.trim()} aria-label="Send" type="submit" className="bb-vc-chat__send">
          <span className="bb-sr">Send</span>
        </Button>
      </form>
      {left < 60 ? <p className="bb-vc-chat__left">{left} characters left</p> : null}
    </aside>
  );
}

/**
 * The meeting's chat button, top right of the stage: shows or hides the chat, with the number of messages that
 * came in while it was hidden. Before joining it is off: only people in the meeting see the chat.
 */
export function VoiceChatButton({ engine, open, disabled = false, onToggle }: { engine: VoiceEngine; open: boolean; disabled?: boolean; onToggle: () => void }) {
  const messages = useVoiceChat(engine);
  const [seen, setSeen] = useState(0);
  // Messages that arrive while the chat is showing are read already; the chat clears when the meeting ends.
  useEffect(() => {
    if (open || messages.length < seen) setSeen(messages.length);
  }, [open, messages.length, seen]);
  const fresh = disabled || open ? 0 : messages.length - seen;
  const label = disabled ? "Chat opens when you join the meeting" : open ? "Hide chat" : fresh > 0 ? `Show chat, ${fresh} new` : "Show chat";
  return (
    <button
      type="button"
      className={cx("bb-vc-cb bb-vc-cb--ghost bb-vc-cb--sm bb-vc-chatbtn", open && "is-active")}
      aria-label={label}
      aria-pressed={disabled ? undefined : open}
      aria-disabled={disabled || undefined}
      title={disabled ? "Chat opens when you join the meeting" : open ? "Hide chat" : "Show chat"}
      onClick={() => {
        if (disabled) return;
        setSeen(messages.length);
        onToggle();
      }}
    >
      <MessageSquare className="bb-ico" aria-hidden />
      {fresh > 0 ? <span className="bb-vc-cb__badge">{fresh}</span> : null}
    </button>
  );
}
