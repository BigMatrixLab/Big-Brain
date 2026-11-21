import type { LucideIcon } from "lucide-react";
import { FileImage, FileSpreadsheet, FileText } from "lucide-react";
import { displayDayKey } from "@big-brain/shared";
import type { AvatarPresence } from "../../display/avatar";
import type { MessageMention } from "./message-text";
import type { WorkAttachment, WorkPerson } from "./types";

export type ChatMessageStatus = "sending" | "sent" | "seen" | "failed";

export interface ChatReaction {
  emoji: string;
  count: number;
  /** The signed-in person reacted with this emoji. */
  mine: boolean;
  /** Who else reacted, for the tooltip: ["Nadia Karim", "Farhan Mahmud"]. "you" is added when `mine`. */
  names?: string[];
}

export interface ChatAuthor extends WorkPerson {
  presence?: AvatarPresence;
}

export interface ChatMessageData {
  id: string;
  /** "system" is a join notice or similar event line. Default "message". */
  kind?: "message" | "system";
  author?: ChatAuthor;
  text: string;
  /** ISO timestamp (UTC). */
  createdAt: string;
  editedAt?: string | null;
  mentions?: MessageMention[];
  reactions?: ChatReaction[];
  replyCount?: number;
  lastReplyAt?: string | null;
  attachments?: WorkAttachment[];
  /** Delivery state of your own messages. */
  status?: ChatMessageStatus;
  /** "Seen by 3". */
  seenCount?: number;
  pinned?: boolean;
}

/** Same author, both regular messages, same Dhaka day and at most `windowMs` apart (5 minutes). */
export function shouldGroupMessages(
  prev: ChatMessageData | undefined,
  next: ChatMessageData,
  windowMs = 5 * 60_000,
): boolean {
  if (!prev || prev.kind === "system" || next.kind === "system") return false;
  if (!prev.author || prev.author.id !== next.author?.id) return false;
  if (prev.status === "failed") return false;
  const gap = Date.parse(next.createdAt) - Date.parse(prev.createdAt);
  return gap >= 0 && gap <= windowMs && displayDayKey(prev.createdAt) === displayDayKey(next.createdAt);
}

export function fileLook(file: WorkAttachment): { icon: LucideIcon; tone: string; type: string } {
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toUpperCase() : "";
  const mime = file.mimeType ?? "";
  if (/sheet|excel|csv/.test(mime) || ["CSV", "XLS", "XLSX", "ODS"].includes(ext))
    return { icon: FileSpreadsheet, tone: "var(--success)", type: ext || "Sheet" };
  if (mime.startsWith("image/") || ["PNG", "JPG", "JPEG", "GIF", "WEBP", "SVG"].includes(ext))
    return { icon: FileImage, tone: "var(--attention)", type: ext || "Image" };
  return { icon: FileText, tone: "var(--accent)", type: ext || "File" };
}

export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
