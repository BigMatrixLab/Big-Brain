import { Mark, markInputRule, mergeAttributes } from "@tiptap/core";

/**
 * The chat marks, written here (not taken from StarterKit) so each one matches the chat grammar:
 * "__x__" is underline (StarterKit would make it bold), and code can sit inside bold, italic and links.
 * Registered in this order; the order is the schema rank that chat-format.ts sorts marks by.
 */

const BOLD = /(?:^|\s)(\*\*(?!\s+\*\*)((?:[^*]+))\*\*(?!\s+\*\*))$/;
const ITALIC_STAR = /(?:^|\s)(\*(?!\s+\*)((?:[^*]+))\*(?!\s+\*))$/;
const ITALIC_UNDERSCORE = /(?:^|\s)(_(?!\s+_)((?:[^_]+))_(?!\s+_))$/;
const UNDERLINE = /(?:^|\s)(__(?!\s+__)((?:[^_]+))__(?!\s+__))$/;
const STRIKE = /(?:^|\s)(~~(?!\s+~~)((?:[^~]+))~~(?!\s+~~))$/;
const CODE = /(^|[^`])`([^`]+)`(?!`)$/;

export const ChatBold = Mark.create({
  name: "bold",
  parseHTML: () => [{ tag: "strong" }, { tag: "b", getAttrs: (node) => (node as HTMLElement).style.fontWeight !== "normal" && null }],
  renderHTML: ({ HTMLAttributes }) => ["strong", HTMLAttributes, 0],
  addCommands() {
    return { toggleBold: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addInputRules() {
    return [markInputRule({ find: BOLD, type: this.type })];
  },
});

export const ChatItalic = Mark.create({
  name: "italic",
  parseHTML: () => [{ tag: "em" }, { tag: "i", getAttrs: (node) => (node as HTMLElement).style.fontStyle !== "normal" && null }],
  renderHTML: ({ HTMLAttributes }) => ["em", HTMLAttributes, 0],
  addCommands() {
    return { toggleItalic: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addInputRules() {
    return [markInputRule({ find: ITALIC_STAR, type: this.type }), markInputRule({ find: ITALIC_UNDERSCORE, type: this.type })];
  },
});

export const ChatUnderline = Mark.create({
  name: "underline",
  parseHTML: () => [{ tag: "u" }],
  renderHTML: ({ HTMLAttributes }) => ["u", HTMLAttributes, 0],
  addCommands() {
    return { toggleUnderline: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addInputRules() {
    return [markInputRule({ find: UNDERLINE, type: this.type })];
  },
});

export const ChatStrike = Mark.create({
  name: "strike",
  parseHTML: () => [{ tag: "s" }, { tag: "del" }, { tag: "strike" }],
  renderHTML: ({ HTMLAttributes }) => ["s", HTMLAttributes, 0],
  addCommands() {
    return { toggleStrike: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addInputRules() {
    return [markInputRule({ find: STRIKE, type: this.type })];
  },
});

export const ChatCode = Mark.create({
  name: "code",
  // Unlike the library's code mark this one does not exclude the others, so "**`x`**" and "[`x`](url)" keep both.
  code: true,
  parseHTML: () => [{ tag: "code" }],
  renderHTML: ({ HTMLAttributes }) => ["code", mergeAttributes({ class: "bb-md__code" }, HTMLAttributes), 0],
  addCommands() {
    return { toggleCode: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addInputRules() {
    return [markInputRule({ find: CODE, type: this.type })];
  },
});
