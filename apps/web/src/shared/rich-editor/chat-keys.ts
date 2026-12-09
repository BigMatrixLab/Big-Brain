import type { Editor } from "@tiptap/core";
import type { ChatEditorProps, ChatSuggestionKey } from "./chat-editor-types";
import { editorText } from "./chat-editor-handle";

const SUGGESTION_KEYS: ReadonlySet<string> = new Set(["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"]);

/** Shift+Enter: a new list item in a list, a new line in code (twice at the end leaves the block), in a quote a hard break, else a new paragraph written with one newline. */
function shiftEnter(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  if (editor.isActive("listItem")) {
    if ($from.parent.content.size === 0) return editor.commands.liftListItem("listItem");
    return editor.commands.splitListItem("listItem");
  }
  if (editor.isActive("codeBlock")) {
    const atEnd = editor.state.selection.empty && $from.parentOffset === $from.parent.content.size;
    if (atEnd && $from.parent.textContent.endsWith("\n")) {
      return editor.chain().deleteRange({ from: $from.pos - 1, to: $from.pos }).exitCode().run();
    }
    return editor.commands.newlineInCode();
  }
  if (editor.isActive("blockquote") && $from.parent.content.size === 0) return editor.commands.liftEmptyBlock();
  if (editor.isActive("blockquote")) return false; // a hard break inside a quote
  // A new paragraph, so "- ", "1. ", "> " and fences work at the start of any line.
  return editor.chain().splitBlock().updateAttributes("paragraph", { soft: true }).run();
}

/**
 * Keys for the chat editor, in this order: IME composition is never touched; suggestion keys go to the picker while it
 * is open; Escape cancels; ArrowUp in an empty editor edits the last message; plain Enter sends; Shift+Enter is a new line.
 */
export function handleChatKey(editor: Editor, event: KeyboardEvent, props: ChatEditorProps): boolean {
  if (event.isComposing || event.keyCode === 229) return false;
  const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
  if (props.suggestionsOpen && plain && SUGGESTION_KEYS.has(event.key) && !(event.key === "Enter" && event.shiftKey)) {
    event.preventDefault();
    props.onSuggestionKey?.(event.key as ChatSuggestionKey);
    return true;
  }
  if (event.key === "Escape") {
    if (!props.onCancel) return false;
    event.preventDefault();
    props.onCancel();
    return true;
  }
  if (event.key === "ArrowUp" && plain && !event.shiftKey && props.onEditLast && editorText(editor) === "") {
    event.preventDefault();
    props.onEditLast();
    return true;
  }
  if (event.key === "Enter" && plain) {
    if (!event.shiftKey) {
      event.preventDefault();
      props.onSubmit();
      return true;
    }
    if (shiftEnter(editor)) {
      event.preventDefault();
      return true;
    }
  }
  return false;
}
