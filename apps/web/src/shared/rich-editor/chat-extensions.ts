import { Extension, type AnyExtension } from "@tiptap/core";
import { CodeBlock } from "@tiptap/extension-code-block";
import { Link } from "@tiptap/extension-link";
import { BulletList, ListItem, OrderedList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extension-placeholder";
import { StarterKit } from "@tiptap/starter-kit";
import { ChatBold, ChatCode, ChatItalic, ChatStrike, ChatUnderline } from "./chat-marks";
import { isSafeLink } from "./markdown-bridge";

export interface ChatExtensionOptions {
  /** Read on every empty-editor render, so it can change. */
  placeholder: () => string;
  /** Called by Mod-K so the editor can open its link field. */
  onLinkShortcut: () => void;
}

/** Links: http, https and mailto only. Same class as the message renderer. */
const ChatLink = Link.configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: false,
  isAllowedUri: (url) => isSafeLink(url),
  HTMLAttributes: { target: "_blank", rel: "noopener noreferrer nofollow", class: "bb-link" },
});

/** A list item is one line of inline text (the chat grammar has no nested lists or line breaks inside an item). */
const ChatListItem = ListItem.extend({ content: "paragraph" });

/** Paragraphs started with Shift+Enter carry soft: true (written with one "\n"; see chat-format.ts). */
const SoftParagraph = Extension.create({
  name: "bbSoftParagraph",
  addGlobalAttributes() {
    return [{ types: ["paragraph"], attributes: { soft: { default: false, rendered: false } } }];
  },
});

function shortcuts({ onLinkShortcut }: Pick<ChatExtensionOptions, "onLinkShortcut">) {
  return Extension.create({
    name: "bbChatShortcuts",
    priority: 1000,
    addKeyboardShortcuts() {
      return {
        "Mod-k": () => {
          onLinkShortcut();
          return true;
        },
        "Mod-b": () => this.editor.commands.toggleBold(),
        "Mod-i": () => this.editor.commands.toggleItalic(),
        "Mod-u": () => this.editor.commands.toggleUnderline(),
        "Mod-e": () => this.editor.commands.toggleCode(),
        "Mod-Shift-x": () => this.editor.commands.toggleStrike(),
        // Backspace in an empty list item leaves the list.
        Backspace: ({ editor }) => {
          const { selection } = editor.state;
          if (!selection.empty) return false;
          const { $from } = selection;
          if ($from.parent.content.size === 0 && $from.depth >= 2 && $from.node($from.depth - 1).type.name === "listItem") {
            return editor.commands.liftListItem("listItem");
          }
          return false;
        },
      };
    },
  });
}

/**
 * The chat extension set: paragraphs, hard breaks, the five marks, links, code block, quote, bullet and numbered
 * lists, undo. No headings, tables, task lists, images or dividers. Classes match the message renderer (.bb-md__*).
 * Marks are listed in schema order: link first (it has the top priority), then the order chat-format.ts sorts by.
 */
export function createChatExtensions({ placeholder, onLinkShortcut }: ChatExtensionOptions): AnyExtension[] {
  return [
    StarterKit.configure({
      bold: false,
      italic: false,
      strike: false,
      underline: false,
      code: false,
      link: false,
      heading: false,
      horizontalRule: false,
      codeBlock: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      dropcursor: false,
      trailingNode: false,
      paragraph: { HTMLAttributes: { class: "bb-md__p" } },
      blockquote: { HTMLAttributes: { class: "bb-md__quote" } },
    }),
    ChatLink,
    ChatBold,
    ChatItalic,
    ChatUnderline,
    ChatStrike,
    ChatCode,
    ChatListItem,
    BulletList.configure({ HTMLAttributes: { class: "bb-md__list" } }),
    OrderedList.configure({ HTMLAttributes: { class: "bb-md__list" } }),
    CodeBlock.configure({ defaultLanguage: null, HTMLAttributes: { class: "bb-md__pre" } }),
    Placeholder.configure({ placeholder: () => placeholder() }),
    SoftParagraph,
    shortcuts({ onLinkShortcut }),
  ];
}
