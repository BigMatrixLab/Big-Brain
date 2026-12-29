import { parseMessageText, type MessageBlock, type MessageInline } from "./message-text";

const MAX = 140;
const MEDIA = { gif: "GIF", sticker: "Sticker", sound: "Sound effect", clip: "Clip", poll: "Poll" };

function inlineText(nodes: MessageInline[]): string {
  return nodes
    .map((n) => (n.type === "text" || n.type === "code" ? n.text : n.type === "lineBreak" ? " " : inlineText(n.children)))
    .join("");
}

function blockText(block: MessageBlock): string {
  if (block.type === "paragraph") return inlineText(block.children);
  if (block.type === "quote") return block.children.map(blockText).join(" ");
  if (block.type === "list") return block.items.map(inlineText).join(", ");
  return block.text;
}

/** The one line a reply shows of the message it answers: plain words without formatting marks, or what kind of message it was. */
export function replyExcerpt(m: { text: string; attachments: { name: string; mimeType: string }[]; media: { kind: "gif" | "sticker" | "sound" | "clip" | "poll"; title: string } | null }): string {
  // The start is enough for one line, and it keeps the server's work small.
  const text = parseMessageText(m.text.slice(0, MAX * 3)).map(blockText).join(" ").replace(/\s+/g, " ").trim();
  if (text) return text.length > MAX ? `${text.slice(0, MAX - 3)}...` : text;
  if (m.media) return m.media.kind === "gif" ? "GIF" : `${MEDIA[m.media.kind]}: ${m.media.title}`;
  const [file] = m.attachments;
  if (!file) return "Message";
  if (m.attachments.length > 1) return `${m.attachments.length} files`;
  return file.mimeType.startsWith("image/") ? "Photo" : file.mimeType.startsWith("audio/") ? "Voice note" : file.name;
}
