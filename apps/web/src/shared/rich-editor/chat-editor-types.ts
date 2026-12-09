export type ChatSuggestionKey = "ArrowUp" | "ArrowDown" | "Enter" | "Tab" | "Escape";

export type ChatFormat = "bold" | "italic" | "underline" | "strike" | "code" | "codeBlock" | "quote" | "bulletList" | "orderedList" | "link";

export interface ChatEditorHandle {
  focus(): void;
  /** Inserts plain text at the caret (line breaks become hard breaks; nothing is parsed). */
  insertText(text: string): void;
  /** Replaces the "@query" before the caret with "@handle ". */
  completeMention(handle: string): void;
  /** Replaces the ":query" before the caret with the emoji. */
  completeEmoji(emoji: string): void;
  /** The message in the chat text format (see chat-format.ts), trimmed. */
  getText(): string;
  /** Reads chat text into the editor and puts the caret at the end. Calls onChange. */
  setText(text: string): void;
  /** Empties the editor. Calls onChange. */
  clear(): void;
  isEmpty(): boolean;
  /** Toggles a format. "link" opens or closes the small address field above the text. */
  format(cmd: ChatFormat): void;
  activeFormats(): ReadonlySet<ChatFormat>;
}

export interface ChatEditorProps {
  /** Accessible name (role textbox, aria-multiline). */
  label: string;
  placeholder?: string;
  /** Chat text to start with. */
  initialText?: string;
  /** Changing this replaces the content with `initialText` (no onChange call). */
  resetKey?: string | number;
  disabled?: boolean;
  /** Grows to this many lines, then scrolls inside. Default 8. */
  maxRows?: number;
  autoFocus?: boolean;
  className?: string;
  /** After every change, with the chat text. Not on first load, not on resetKey. */
  onChange(text: string, isEmpty: boolean): void;
  /** Plain Enter (no Shift, Alt or Ctrl), never while an IME is composing and never while suggestionsOpen. */
  onSubmit(): void;
  /** Escape when no suggestion menu is open. */
  onCancel?(): void;
  /** ArrowUp when the editor is empty. */
  onEditLast?(): void;
  /** The text after "@" being typed at the caret, null otherwise. Called only when the value changes. */
  onMentionQuery?(query: string | null): void;
  /** The text after ":" being typed at the caret, null otherwise. Called only when the value changes. */
  onEmojiQuery?(query: string | null): void;
  /** While true, ArrowUp, ArrowDown, Enter, Tab and Escape go to onSuggestionKey and are prevented. */
  suggestionsOpen?: boolean;
  onSuggestionKey?(key: ChatSuggestionKey): void;
  /** Return true if handled (the paste is then cancelled). Also used for dropped files. */
  onPasteFiles?(files: File[]): boolean;
  /** The selection or content changed; a toolbar can re-read activeFormats(). */
  onSelectionChange?(): void;
  onFocus?(): void;
  onBlur?(): void;
  onReady?(handle: ChatEditorHandle): void;
}
