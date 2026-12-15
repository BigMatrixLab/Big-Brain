import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Check, Columns3 } from "lucide-react";
import { parseMessageText, type MessageBlock, type MessageInline } from "@big-brain/shared";
import { cx } from "../../lib/cx";

/** A person mentioned in a message. `handle` is the text after "@" as it appears in the message. */
export interface MessageMention {
  id: string;
  handle: string;
  name?: string;
  /** Role colour of the person. Used with `fullNames`. */
  color?: string;
}

/** A card named in a message, drawn as a chip that opens it. Keyed by upper case reference ("SCR-42"). */
export interface MessageCard {
  title: string;
  href: string;
  /** The lane it is in, for the tooltip. */
  listName?: string;
  done?: boolean;
}

const CARD_REFERENCE = /(?<![A-Za-z0-9-])([A-Za-z0-9]{2,10}-\d{1,6})(?![A-Za-z0-9])/g;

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
export function tokenizeMessage(text: string, mentions: MessageMention[] = [], options: { links?: boolean } = {}): MessageToken[] {
  const withLinks = options.links !== false;
  const handles = [...mentions].sort((a, b) => b.handle.length - a.handle.length);
  const mentionSource = handles.length
    ? `@(${handles.map((m) => escapeRegExp(m.handle)).join("|")})(?![\\p{L}\\p{N}_])`
    : null;
  // `(?!)` never matches: with links off only mentions are found, and group 1 stays empty.
  const urlSource = withLinks ? URL_SOURCE : "(?!)";
  const pattern = new RegExp(mentionSource ? `(${urlSource})|${mentionSource}` : `(${urlSource})`, "giu");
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
  /** Card references found in the text, drawn as chips. References not listed stay plain text. */
  cards?: Record<string, MessageCard>;
  /** Show a mention as the person's full name in their role colour, instead of the typed "@Handle". */
  fullNames?: boolean;
}

/** Message text, Discord style: formatting, links and mentions. Nothing is parsed as HTML, so it is safe to render. */
export function MessageText({ text, mentions, currentUserId, onMentionClick, cards, fullNames }: MessageTextProps) {
  const ctx: RenderContext = { mentions: mentions ?? [], currentUserId, onMentionClick, cards, fullNames };
  return <>{parseMessageText(text).map((block, i) => renderBlock(block, ctx, `b${i}`))}</>;
}

interface RenderContext {
  mentions: MessageMention[];
  currentUserId?: string;
  onMentionClick?: (mention: MessageMention) => void;
  cards?: Record<string, MessageCard>;
  fullNames?: boolean;
}

function renderBlock(block: MessageBlock, ctx: RenderContext, key: string): ReactNode {
  switch (block.type) {
    case "paragraph":
      return (
        <p key={key} className="bb-md__p">
          {renderInline(block.children, ctx, key)}
        </p>
      );
    case "quote":
      return (
        <blockquote key={key} className="bb-md__quote">
          {block.children.map((child, i) => renderBlock(child, ctx, `${key}.${i}`))}
        </blockquote>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag key={key} className="bb-md__list">
          {block.items.map((item, i) => (
            <li key={i}>{renderInline(item, ctx, `${key}.${i}`)}</li>
          ))}
        </Tag>
      );
    }
    case "codeBlock":
      return (
        <pre key={key} className="bb-md__pre" tabIndex={0} aria-label={block.lang ? `${block.lang} code` : "Code"}>
          <code>{block.text}</code>
        </pre>
      );
  }
}

function renderInline(nodes: MessageInline[], ctx: RenderContext, key: string): ReactNode[] {
  return nodes.map((node, i) => {
    const k = `${key}.${i}`;
    switch (node.type) {
      case "text":
        return <Fragment key={k}>{renderMentions(node.text, ctx, k)}</Fragment>;
      case "lineBreak":
        return <br key={k} />;
      case "bold":
        return <strong key={k}>{renderInline(node.children, ctx, k)}</strong>;
      case "italic":
        return <em key={k}>{renderInline(node.children, ctx, k)}</em>;
      case "underline":
        return <u key={k}>{renderInline(node.children, ctx, k)}</u>;
      case "strike":
        return <s key={k}>{renderInline(node.children, ctx, k)}</s>;
      case "code":
        return (
          <code key={k} className="bb-md__code">
            {node.text}
          </code>
        );
      case "link":
        return (
          <a key={k} className={cx("bb-link", node.auto && "break-all")} href={node.href} target="_blank" rel="noopener noreferrer nofollow">
            {renderInline(node.children, ctx, k)}
          </a>
        );
    }
  });
}

/** Mentions tint inside plain text. Links were already made by the parser. */
function renderMentions(text: string, ctx: RenderContext, key: string): ReactNode[] {
  return tokenizeMessage(text, ctx.mentions, { links: false }).map((token, i) => {
    if (token.type === "text") return renderCards(token.text, ctx, `${key}.t${i}`);
    if (token.type === "link") return token.href;
    const me = token.mention.id === ctx.currentUserId;
    const full = ctx.fullNames && token.mention.name ? token.mention : null;
    const content = (
      <>
        {full ? `@${full.name}` : token.text}
        {me && <span className="bb-sr"> (you)</span>}
      </>
    );
    return ctx.onMentionClick ? (
      <button
        key={`${key}.m${i}`}
        type="button"
        data-me={me || undefined}
        className={cx("bb-mention cursor-pointer border-0 font-[inherit]", full && "bb-name bb-mention--person")}
        style={full?.color ? ({ "--role": full.color } as CSSProperties) : undefined}
        onClick={() => ctx.onMentionClick?.(token.mention)}
      >
        {content}
      </button>
    ) : (
      <span
        key={`${key}.m${i}`}
        className={cx("bb-mention", full && "bb-name bb-mention--person")}
        style={full?.color ? ({ "--role": full.color } as CSSProperties) : undefined}
        data-me={me || undefined}
      >
        {content}
      </span>
    );
  });
}

/** Plain text with card references that are known turned into chips. */
function renderCards(text: string, ctx: RenderContext, key: string): ReactNode {
  const cards = ctx.cards;
  if (!cards || Object.keys(cards).length === 0) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(CARD_REFERENCE)) {
    const ref = (match[1] ?? "").toUpperCase();
    const card = cards[ref];
    if (!card) continue;
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    out.push(
      <a
        key={`${key}.c${start}`}
        href={card.href}
        title={card.listName ? `${card.title} (${card.listName})` : card.title}
        className="mx-0.5 inline-flex max-w-full items-center gap-1 rounded-card border border-separator bg-surface-raised px-1.5 align-baseline text-[0.92em] text-text no-underline hover:border-accent-text"
      >
        <Columns3 className="bb-ico shrink-0" aria-hidden />
        <span className="shrink-0 whitespace-nowrap font-medium">{ref}</span>
        <span className="truncate text-text-muted">{card.title}</span>
        {card.done ? (
          <>
            <Check className="bb-ico shrink-0" aria-hidden />
            <span className="bb-sr">(Done)</span>
          </>
        ) : null}
      </a>,
    );
    last = start + match[0].length;
  }
  if (out.length === 0) return text;
  if (last < text.length) out.push(text.slice(last));
  // Keyed: renderMentions returns these in a list.
  return <Fragment key={key}>{out}</Fragment>;
}
