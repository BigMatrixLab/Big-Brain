import type { ChatMessageRecord } from "@big-brain/types";

/** "Forwarded from Name:" plus the text as a quote. Files are not copied. */
export function forwardText(record: Pick<ChatMessageRecord, "text" | "author">): string {
  const quoted = record.text
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
  return `Forwarded from ${record.author?.name ?? "someone"}:\n${quoted}`;
}
