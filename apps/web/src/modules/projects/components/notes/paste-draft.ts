import { isMarkdownFile, NOTE_FILE_MAX_BYTES, pasteToMarkdown } from "@/shared/markdown/html-to-markdown";
import { titleFromMarkdown } from "@/shared/markdown/markdown-outline";

export const NOTE_TITLE_MAX = 120;
export const NOTE_BODY_MAX = 100_000;
export const FILE_ERROR = "Choose a Markdown or text file under 1 MB.";

export interface NoteDraft {
  title: string;
  body: string;
}

/** A new, unsaved note from clipboard text (and HTML, converted to Markdown). Null when there is nothing to keep. */
export function draftFromClipboard(clip: { text: string; html?: string }): NoteDraft | null {
  const body = pasteToMarkdown(clip).trim();
  if (!body) return null;
  return { title: titleFromMarkdown(body).slice(0, NOTE_TITLE_MAX), body };
}

export type FileDraftResult = { ok: true; draft: NoteDraft } | { ok: false; error: string };

/** A draft from a dropped or chosen file: .md, .markdown or .txt, up to 1 MB. `read` is File.text(). */
export async function draftFromFile(file: Pick<File, "name" | "type" | "size">, read: () => Promise<string>): Promise<FileDraftResult> {
  if (!isMarkdownFile(file) || file.size > NOTE_FILE_MAX_BYTES) return { ok: false, error: FILE_ERROR };
  let text: string;
  try {
    text = await read();
  } catch {
    return { ok: false, error: "Could not read that file. Try again." };
  }
  const draft = draftFromClipboard({ text });
  if (!draft) return { ok: false, error: "That file is empty." };
  return { ok: true, draft };
}

/** A caret-aware insert of `text` into `value` replacing the selection. */
export function insertAt(value: string, start: number, end: number, text: string): { value: string; caret: number } {
  return { value: value.slice(0, start) + text + value.slice(end), caret: start + text.length };
}
