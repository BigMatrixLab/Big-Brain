import type { Editor } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";
import { chatTextToDoc, docToChatText, plainToInline } from "./chat-format";
import type { ChatEditorHandle, ChatFormat } from "./chat-editor-types";
import { EMOJI_AT_CARET, MENTION_AT_CARET, triggerRange } from "./chat-suggest";

/** The chat text of the editor, trimmed. */
export function editorText(editor: Editor): string {
  return docToChatText(editor.getJSON());
}

/** Puts the caret at the end of the document without focusing the editor. */
export function caretToEnd(editor: Editor): void {
  editor.commands.command(({ tr, dispatch }) => {
    dispatch?.(tr.setSelection(Selection.atEnd(tr.doc)));
    return true;
  });
}

/** Replaces the content with chat text. `emit` decides whether onChange hears about it. */
export function replaceText(editor: Editor, text: string, emit: boolean): void {
  editor.commands.setContent(chatTextToDoc(text), { emitUpdate: emit });
  caretToEnd(editor);
}

const ACTIVE: ReadonlyArray<[ChatFormat, string]> = [
  ["bold", "bold"],
  ["italic", "italic"],
  ["underline", "underline"],
  ["strike", "strike"],
  ["code", "code"],
  ["codeBlock", "codeBlock"],
  ["quote", "blockquote"],
  ["bulletList", "bulletList"],
  ["orderedList", "orderedList"],
  ["link", "link"],
];

/** Builds the imperative handle the composer uses. `toggleLink` opens or closes the address field. */
export function createChatHandle(editor: Editor, toggleLink: () => void): ChatEditorHandle {
  const complete = (pattern: RegExp, text: string): void => {
    const range = triggerRange(editor.state, pattern);
    const node = { type: "text", text };
    const chain = editor.chain().focus();
    (range ? chain.insertContentAt(range, node) : chain.insertContent(node)).run();
  };
  return {
    focus: () => {
      editor.commands.focus();
    },
    insertText: (text) => {
      const content = plainToInline(text);
      if (content.length) editor.chain().focus().insertContent(content).run();
    },
    completeMention: (handle) => complete(MENTION_AT_CARET, `@${handle} `),
    completeEmoji: (emoji) => complete(EMOJI_AT_CARET, emoji),
    getText: () => editorText(editor),
    setText: (text) => replaceText(editor, text, true),
    clear: () => replaceText(editor, "", true),
    isEmpty: () => editorText(editor) === "",
    format: (cmd) => {
      const chain = editor.chain().focus();
      switch (cmd) {
        case "bold": chain.toggleBold().run(); break;
        case "italic": chain.toggleItalic().run(); break;
        case "underline": chain.toggleUnderline().run(); break;
        case "strike": chain.toggleStrike().run(); break;
        case "code": chain.toggleCode().run(); break;
        case "codeBlock": chain.toggleCodeBlock().run(); break;
        case "quote": chain.toggleBlockquote().run(); break;
        case "bulletList": chain.toggleBulletList().run(); break;
        case "orderedList": chain.toggleOrderedList().run(); break;
        case "link": toggleLink(); break;
      }
    },
    activeFormats: () => new Set(ACTIVE.filter(([, name]) => editor.isActive(name)).map(([format]) => format)),
  };
}
