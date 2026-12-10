import type { ChatAttachment, ChatMessageRecord } from "@big-brain/types";

/** Web addresses typed in a message, in order, each once, without the punctuation that ends a sentence. */
export function linksIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"')\]]+/g) ?? [];
  const cleaned = found.map((u) => u.replace(/[.,;:!?]+$/, ""));
  return [...new Set(cleaned)];
}

export type FileEntry<T> = { messageId: string; authorName: string; createdAt: string; item: T };

function entry<T>(m: ChatMessageRecord, item: T): FileEntry<T> {
  return { messageId: m.id, authorName: m.author?.name ?? "Someone", createdAt: m.createdAt, item };
}

/** Every picture across the messages, newest message first. */
export function imageEntries(messages: ChatMessageRecord[]): FileEntry<ChatAttachment>[] {
  return messages.flatMap((m) => m.attachments.filter((a) => a.mimeType.startsWith("image/")).map((a) => entry(m, a)));
}

/** Every file that is not a picture. */
export function documentEntries(messages: ChatMessageRecord[]): FileEntry<ChatAttachment>[] {
  return messages.flatMap((m) => m.attachments.filter((a) => !a.mimeType.startsWith("image/")).map((a) => entry(m, a)));
}

/** Every link, with the host shown as its label. */
export function linkEntries(messages: ChatMessageRecord[]): FileEntry<{ url: string; host: string }>[] {
  return messages.flatMap((m) =>
    linksIn(m.text).map((url) => {
      let host = url;
      try {
        host = new URL(url).host.replace(/^www\./, "");
      } catch {
        /* keep the raw text */
      }
      return entry(m, { url, host });
    }),
  );
}
