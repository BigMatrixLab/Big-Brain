import type { ChatMessageRecord } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";

export type ExportFormat = "text" | "csv" | "json";

/** One line of an export: what the person could see, flattened. */
export interface ExportRow {
  id: string;
  sentAt: string;
  author: string;
  text: string;
  attachments: string[];
  reactions: string[];
  /** The id of the message this answers, or "" for a message in the channel. */
  inThreadOf: string;
  /** The id of the message it replies to in the channel, or "". */
  replyTo: string;
  /** Who and what that was, for the text file: "Nadia Karim: See you at 4". */
  replyToText: string;
  edited: boolean;
  deleted: boolean;
  urgent: boolean;
  secret: boolean;
}

function describeMedia(m: ChatMessageRecord): string {
  if (!m.media) return "";
  const what = { gif: "GIF", sticker: "Sticker", sound: "Sound", clip: "Clip", poll: "Poll" }[m.media.kind];
  return `[${what}: ${m.media.title}]`;
}

/** The message as an export row. System lines read as their own text. Deleted messages keep no text. */
export function toRow(m: ChatMessageRecord): ExportRow {
  const text = m.deletedAt ? "" : [m.text, describeMedia(m)].filter(Boolean).join(" ");
  return {
    id: m.id,
    sentAt: m.createdAt,
    author: m.author?.name ?? (m.kind === "system" ? "System" : "Someone"),
    text,
    attachments: m.deletedAt ? [] : m.attachments.map((a) => a.name),
    reactions: m.reactions.map((r) => `${r.emoji} ${r.count}`),
    inThreadOf: m.threadRootId ?? "",
    replyTo: m.replyTo?.id ?? "",
    replyToText: m.replyTo ? `${m.replyTo.authorName}: ${m.replyTo.deleted ? "(message deleted)" : m.replyTo.text}` : "",
    edited: m.editedAt !== null,
    deleted: m.deletedAt !== null,
    urgent: m.urgent,
    secret: m.secretTo !== null,
  };
}

/** Oldest first; a thread's replies follow its root. Each message once. */
export function orderForExport(channel: ChatMessageRecord[], repliesByRoot: Map<string, ChatMessageRecord[]>): ChatMessageRecord[] {
  const seen = new Set<string>();
  const out: ChatMessageRecord[] = [];
  const add = (m: ChatMessageRecord) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    out.push(m);
  };
  for (const root of [...channel].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) {
    add(root);
    for (const reply of repliesByRoot.get(root.id) ?? []) add(reply);
  }
  return out;
}

export function toText(title: string, rows: ExportRow[]): string {
  const lines = rows.map((r) => {
    const body = r.deleted ? "(message deleted)" : r.text;
    const extras = [
      r.replyToText ? `replying to ${r.replyToText}` : "",
      r.attachments.length ? `files: ${r.attachments.join(", ")}` : "",
      r.reactions.length ? `reactions: ${r.reactions.join(" ")}` : "",
      r.edited ? "edited" : "",
      r.urgent ? "urgent" : "",
      r.secret ? "secret" : "",
    ].filter(Boolean);
    const head = `[${formatDateTime(r.sentAt)}] ${r.author}: ${body}`;
    const tail = extras.length ? ` (${extras.join("; ")})` : "";
    return `${r.inThreadOf ? "    Reply " : ""}${head}${tail}`;
  });
  return `${title}\nExported messages: ${rows.length}\n\n${lines.join("\n")}\n`;
}

/** A CSV cell. A leading = + - @ is defused so a spreadsheet never runs a message as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: ExportRow[]): string {
  const head = ["id", "sent_at", "author", "text", "attachments", "reactions", "in_thread_of", "reply_to", "edited", "deleted", "urgent", "secret"];
  const body = rows.map((r) =>
    [r.id, r.sentAt, r.author, r.text, r.attachments.join("; "), r.reactions.join(" "), r.inThreadOf, r.replyTo, r.edited, r.deleted, r.urgent, r.secret]
      .map((v) => csvCell(String(v)))
      .join(","),
  );
  // The byte order mark makes Excel read Bangla and other non-English text correctly.
  return `\uFEFF${[head.join(","), ...body].join("\r\n")}\r\n`;
}

export function toJson(title: string, rows: ExportRow[]): string {
  return `${JSON.stringify({ conversation: title, messages: rows }, null, 2)}\n`;
}

export const EXPORT_MIME: Record<ExportFormat, string> = { text: "text/plain;charset=utf-8", csv: "text/csv;charset=utf-8", json: "application/json" };
export const EXPORT_EXT: Record<ExportFormat, string> = { text: "txt", csv: "csv", json: "json" };

/** "scriptor-2026-12-10.csv": the channel name and the Dhaka day. */
export function exportFileName(name: string, format: ExportFormat, day: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "chat";
  return `${base}-${day}.${EXPORT_EXT[format]}`;
}
