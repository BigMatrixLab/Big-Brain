import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

/** A person mentioned in a message. `handle` is the text after "@" as it appears in the message. */
export interface MessageMention {
  id: string;
  handle: string;
  name?: string;
}

const URL_SOURCE = String.raw`https?:\/\/[^\s<>"'\x60]+`;
const TRAILING = /[.,;:!?'"]+$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Removes sentence punctuation that follows a URL, and a closing bracket the URL did not open. */
function trimUrl(raw: string): { url: string; rest: string } {
  let url = raw.replace(TRAILING, "");
  if (url.endsWith(")") && !url.includes("(")) url = url.slice(0, -1).replace(TRAILING, "");
  return { url, rest: raw.slice(url.length) };
}

export type MessageToken =
  | { type: "text"; text: string }
  | { type: "link"; href: string }
  | { type: "mention"; text: string; mention: MessageMention };

/**
 * Splits message text into plain text, links and mentions. Only http and https
 * links become links, and nothing is ever parsed as HTML, so message text is safe to render.
 */
export function tokenizeMessage(text: string, mentions: MessageMention[] = []): MessageToken[] {
  const handles = [...mentions].sort((a, b) => b.handle.length - a.handle.length);
  const mentionSource = handles.length
    ? `@(${handles.map((m) => escapeRegExp(m.handle)).join("|")})(?![\\p{L}\\p{N}_])`
    : null;
  const pattern = new RegExp(mentionSource ? `(${URL_SOURCE})|${mentionSource}` : `(${URL_SOURCE})`, "giu");
  const tokens: MessageToken[] = [];
  let last = 0;
  const pushText = (value: string) => {
    if (!value) return;
    const prev = tokens[tokens.length - 1];
    if (prev?.type === "text") prev.text += value;
    else tokens.push({ type: "text", text: value });
  };
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    pushText(text.slice(last, start));
    if (match[1]) {
      const { url, rest } = trimUrl(match[1]);
      tokens.push({ type: "link", href: url });
      pushText(rest);
    } else {
      const handle = match[2] ?? "";
      const mention = handles.find((m) => m.handle.toLowerCase() === handle.toLowerCase());
      if (mention) tokens.push({ type: "mention", text: `@${handle}`, mention });
      else pushText(match[0]);
    }
    last = start + match[0].length;
  }
  pushText(text.slice(last));
  return tokens;
}

export interface MessageTextProps {
  text: string;
  mentions?: MessageMention[];
  /** Mentions of this person get `data-me` and a screen-reader note. */
  currentUserId?: string;
  onMentionClick?: (mention: MessageMention) => void;
}

/** Message text with mentions tinted and links made clickable. Line breaks are kept by the caller's `whitespace-pre-wrap`. */
export function MessageText({ text, mentions, currentUserId, onMentionClick }: MessageTextProps) {
  const nodes: ReactNode[] = tokenizeMessage(text, mentions).map((token, i) => {
    if (token.type === "text") return token.text;
    if (token.type === "link")
      return (
        <a key={i} className="bb-link break-all" href={token.href} target="_blank" rel="noopener noreferrer nofollow">
          {token.href}
        </a>
      );
    const me = token.mention.id === currentUserId;
    const content = (
      <>
        {token.text}
        {me && <span className="bb-sr"> (you)</span>}
      </>
    );
    return onMentionClick ? (
      <button
        key={i}
        type="button"
        data-me={me || undefined}
        className={cx("bb-mention cursor-pointer border-0 font-[inherit]")}
        onClick={() => onMentionClick(token.mention)}
      >
        {content}
      </button>
    ) : (
      <span key={i} className="bb-mention" data-me={me || undefined}>
        {content}
      </span>
    );
  });
  return <>{nodes}</>;
}
