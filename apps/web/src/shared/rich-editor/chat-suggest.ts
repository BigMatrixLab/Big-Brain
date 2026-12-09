import type { EditorState } from "@tiptap/pm/state";

/** Same patterns as packages/ui/src/modules/work/composer.tsx, so the pickers behave as before. */
export const MENTION_AT_CARET = /(^|\s)@([\p{L}\p{N}_.-]*)$/u;
export const EMOJI_AT_CARET = /(^|\s):([a-z0-9_+-]+)$/i;

/** Text of the current text block before the caret (a hard break counts as "\n"), or null when there is no caret or it is in code. */
export function textBeforeCaret(state: EditorState): string | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) return null;
  return $from.parent.textBetween(0, $from.parentOffset, "\n", "\n");
}

export interface CaretQueries {
  mention: string | null;
  emoji: string | null;
}

export function caretQueries(state: EditorState): CaretQueries {
  const before = textBeforeCaret(state);
  if (before === null) return { mention: null, emoji: null };
  return { mention: MENTION_AT_CARET.exec(before)?.[2] ?? null, emoji: EMOJI_AT_CARET.exec(before)?.[2] ?? null };
}

/** The range of "@query" or ":query" right before the caret, or null. */
export function triggerRange(state: EditorState, pattern: RegExp): { from: number; to: number } | null {
  const before = textBeforeCaret(state);
  const match = before === null ? null : pattern.exec(before);
  if (!match) return null;
  const to = state.selection.from;
  return { from: to - (match[0].length - (match[1]?.length ?? 0)), to };
}
