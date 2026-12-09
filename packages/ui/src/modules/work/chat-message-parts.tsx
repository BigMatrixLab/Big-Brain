import type { ReactNode } from "react";
import { displayDayKey, formatDate } from "@big-brain/shared";
import { cx } from "../../lib/cx";

type DateInput = Date | string | number;

export interface ChatDayDividerProps {
  /** Any time on the day. Shows "Today", "Yesterday" or "Thu 20 Nov 2026". */
  date: DateInput;
  now?: DateInput;
  className?: string;
}

/** Day line between messages. */
export function ChatDayDivider({ date, now = Date.now(), className }: ChatDayDividerProps) {
  const day = displayDayKey(date);
  const today = displayDayKey(now);
  const yesterday = displayDayKey(new Date(now).getTime() - 86_400_000);
  const label = day === today ? "Today" : day === yesterday ? "Yesterday" : formatDate(date);
  return (
    <div className={cx("bb-daydivider", className)}>
      <span className="bb-label">{label}</span>
    </div>
  );
}

export interface TypingIndicatorProps {
  /** First names of the people typing now. Empty renders the quiet live region only. */
  names: string[];
  className?: string;
}

/** "Nadia is typing", "Nadia and Farhan are typing", "Several people are typing". */
export function typingText(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
  return "Several people are typing";
}

export function TypingIndicator({ names, className }: TypingIndicatorProps) {
  const text = typingText(names);
  return (
    <div className={cx("bb-typing min-h-5", className)} aria-live="polite">
      {text && (
        <>
          <i aria-hidden />
          <i aria-hidden />
          <i aria-hidden />
          {text}
        </>
      )}
    </div>
  );
}

export interface ClutterLineProps {
  /** "4 join and bot messages hidden". */
  label: ReactNode;
  expanded?: boolean;
  onToggle: () => void;
  className?: string;
}

/** The one line that stands in for hidden join notices and bot posts when Clear clutter is on. */
export function ClutterLine({ label, expanded = false, onToggle, className }: ClutterLineProps) {
  return (
    <div className={cx("bb-hidden-line", className)}>
      {label}
      <button type="button" aria-expanded={expanded} onClick={onToggle}>
        {expanded ? "Hide" : "Show"}
      </button>
    </div>
  );
}

export interface ChatLogProps {
  /** "Messages in #lab-general". */
  label: string;
  children: ReactNode;
  className?: string;
}

/** The message list: a `log` region, so new messages are announced politely. */
export function ChatLog({ label, children, className }: ChatLogProps) {
  return (
    <div role="log" aria-label={label} aria-live="polite" className={cx("flex min-w-0 flex-col gap-1", className)}>
      {children}
    </div>
  );
}
