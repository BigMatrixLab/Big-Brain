import { formatDayKey, formatDate, dhakaDayKey } from "./time";

/*
 * A card written out as one prompt for an AI coding agent: the card's facts, description, checklist, attachment
 * names and comments, then a fixed task block that asks the agent to plan and implement in one run. Built in the
 * browser from a card the person can already read; nothing here touches the network.
 */

/** The parts of a card the prompt uses. The card detail from the API fits this shape. */
export interface PromptCard {
  ref: string;
  title: string;
  priority: "low" | "medium" | "high" | string;
  labels: { name: string }[];
  assignees: { name: string }[];
  startOn: string | null;
  dueOn: string | null;
  done?: boolean;
  description: string;
  checklistItems: { text: string; done: boolean }[];
  attachments: { name: string; mimeType: string; sizeBytes: number }[];
  comments: { author: { name: string }; text: string; createdAt: string }[];
  source: { conversationName: string | null } | null;
}

export interface PromptContext {
  projectName: string;
  /** The lane the card sits in ("In progress"). */
  laneName: string;
  /** Absolute link to the card in the app. */
  cardUrl: string;
  /** Absolute link to the source chat message, when the person may read it. */
  sourceUrl?: string | null;
  /** "Now", for the overdue note. */
  now?: Date | number;
}

/** Most comments written into the prompt (the newest ones). */
export const PROMPT_MAX_COMMENTS = 10;
/** The longest a prompt gets before comments, then checklist detail, are trimmed. */
export const PROMPT_MAX_CHARS = 20_000;

/** The closing block. Fixed text; only the card's ref changes. Never trimmed. */
export function promptTaskBlock(ref: string): string {
  return `---

## Your task

You are working in this project's codebase. Do card ${ref} end to end: plan it, then implement it, in this one session.

1. Understand. Read the card above in full: the description, the open checklist items, the comments (later comments can change the plan), and the attachment names. If something is missing or two statements conflict, ask me before you build on a guess.
2. Explore. Find the code that this card touches before you change anything. Read the project's own instructions and rules (CLAUDE.md, docs, existing tests and conventions) and follow them.
3. Plan. Write a short plan first: the files you will change, the approach, what you will not do, and how you will check it. Show it to me. If it is small and clear, continue without waiting. If it is large, risky or ambiguous, stop and wait for my answer.
4. Implement. Make the smallest change that fully solves the card. Keep to the existing style and structure. Do not refactor unrelated code. Cover each open checklist item, or say why one does not apply.
5. Verify. Run the type check, the linter and the relevant tests. Add or update tests for the behaviour you changed. Fix what fails. Do not skip or weaken a test to get green.
6. Report. Finish with: what changed (by file), how you checked it, anything you could not do and why, and any follow-up the card needs. Quote the checklist and say which items are done.

Rules: do not invent requirements that are not in the card. Do not touch secrets, credentials or production data. Do not delete data or run destructive commands. Do not commit or push unless I ask. If a file mentioned in the card is not available to you, say so and continue with what you have.`;
}

const PRIORITY_WORD: Record<string, string> = { low: "Low", medium: "Medium", high: "High" };

function sizeWord(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000);
}

function datesLine(card: PromptCard, now: Date | number): string | null {
  const parts: string[] = [];
  if (card.startOn) parts.push(`starts ${formatDayKey(card.startOn)}`);
  if (card.dueOn) {
    let due = `due ${formatDayKey(card.dueOn)}`;
    const late = daysBetween(card.dueOn, dhakaDayKey(now));
    if (late > 0 && !card.done) due += ` (overdue by ${plural(late, "day")})`;
    parts.push(due);
  }
  return parts.length > 0 ? parts.join(", ") : null;
}

function header(card: PromptCard, ctx: PromptContext): string {
  const lines = [
    `# Task ${card.ref}: ${card.title.trim()}`,
    "",
    `Project: ${ctx.projectName}`,
    `Status: ${ctx.laneName}`,
    `Priority: ${PRIORITY_WORD[card.priority] ?? card.priority}`,
  ];
  const dates = datesLine(card, ctx.now ?? Date.now());
  if (dates) lines.push(`Dates: ${dates}`);
  if (card.assignees.length > 0) lines.push(`Assignees: ${card.assignees.map((p) => p.name).join(", ")}`);
  if (card.labels.length > 0) lines.push(`Labels: ${card.labels.map((l) => l.name).join(", ")}`);
  if (card.source) {
    const where = card.source.conversationName ? `chat message in ${card.source.conversationName}` : "a chat message";
    lines.push(`Source: ${where}${ctx.sourceUrl ? ` (${ctx.sourceUrl})` : ""}`);
  }
  lines.push(`Card: ${ctx.cardUrl}`);
  return lines.join("\n");
}

function checklist(items: PromptCard["checklistItems"]): string | null {
  if (items.length === 0) return null;
  const done = items.filter((i) => i.done).length;
  return [`## Checklist (${done} of ${items.length} done)`, ...items.map((i) => `- [${i.done ? "x" : " "}] ${i.text.trim()}`)].join("\n");
}

function attachments(items: PromptCard["attachments"]): string | null {
  if (items.length === 0) return null;
  return [`## Attachments (${items.length}, contents not included)`, ...items.map((a) => `- ${a.name} (${a.mimeType}, ${sizeWord(a.sizeBytes)})`)].join("\n");
}

function comments(all: PromptCard["comments"], keep: number): string | null {
  if (all.length === 0) return null;
  const ordered = [...all].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const shown = keep > 0 ? ordered.slice(-keep) : [];
  const title = shown.length === all.length ? `## Comments (${all.length}, oldest first)` : `## Comments (last ${shown.length} of ${all.length}, oldest first; ${plural(all.length - shown.length, "earlier comment")} left out)`;
  if (shown.length === 0) return `## Comments (${plural(all.length, "comment")} left out to keep this short)`;
  return [title, ...shown.map((c) => `- ${c.author.name}, ${formatDate(c.createdAt)}: ${c.text.trim().replace(/\n+/g, "\n  ")}`)].join("\n");
}

/** The whole prompt for one card. */
export function cardToPrompt(card: PromptCard, ctx: PromptContext): string {
  const build = (keepComments: number, keepChecklist: boolean): string => {
    const description = card.description.trim();
    const sections = [
      header(card, ctx),
      description ? `## Description\n${description}` : null,
      keepChecklist ? checklist(card.checklistItems) : null,
      attachments(card.attachments),
      comments(card.comments, keepComments),
    ].filter((s): s is string => s !== null);
    return `${sections.join("\n\n")}\n\n${promptTaskBlock(card.ref)}\n`;
  };
  let keep = Math.min(PROMPT_MAX_COMMENTS, card.comments.length);
  let text = build(keep, true);
  // Too long: fewer comments first, then none, then the checklist as a count. The description and the task stay.
  while (text.length > PROMPT_MAX_CHARS && keep > 0) {
    keep = Math.max(0, keep - 2);
    text = build(keep, true);
  }
  if (text.length > PROMPT_MAX_CHARS) text = build(0, false);
  return text;
}
