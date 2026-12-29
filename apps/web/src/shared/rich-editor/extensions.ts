import { Extension, type AnyExtension, type Node } from "@tiptap/core";
import { CodeBlock } from "@tiptap/extension-code-block";
import { Image } from "@tiptap/extension-image";
import { Link } from "@tiptap/extension-link";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extension-placeholder";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { StarterKit } from "@tiptap/starter-kit";
import { noteImageFileId } from "@big-brain/shared";
import { loadImageUrl } from "@/shared/files/use-image-url";
import { encodeText, isSafeImage, isSafeLink, type TextEncodingManager } from "./markdown-bridge";

export type RichEditorMode = "note";

export interface ExtensionOptions {
  mode: RichEditorMode;
  placeholder?: string;
  /** Called by Mod-K so the toolbar can open its link field. */
  onLinkShortcut?: () => void;
}

/** Images by https link and stored pictures ("bb-file:"); anything else is shown as its alt text. */
const SafeImage = Image.configure({ inline: true, allowBase64: false }).extend({
  parseMarkdown: (token, helpers) =>
    isSafeImage(String(token.href ?? ""))
      ? helpers.createNode("image", { src: token.href, title: token.title, alt: token.text })
      : helpers.createTextNode(String(token.text ?? "")),
  renderHTML({ HTMLAttributes }) {
    const src = typeof HTMLAttributes.src === "string" ? HTMLAttributes.src : "";
    if (!isSafeImage(src)) return ["span", {}, String(HTMLAttributes.alt ?? "")];
    return ["img", { ...HTMLAttributes, loading: "lazy", decoding: "async", referrerpolicy: "no-referrer", class: "bb-mdoc__img" }];
  },
  // The text holds a stored picture's id; the editor shows it through a signed link fetched when it is drawn.
  addNodeView() {
    return ({ node, HTMLAttributes }) => {
      const src = String(node.attrs.src ?? "");
      const alt = String(node.attrs.alt ?? "");
      const fileId = noteImageFileId(src);
      const img = document.createElement("img");
      img.className = "bb-mdoc__img";
      img.alt = alt;
      if (typeof HTMLAttributes.title === "string") img.title = HTMLAttributes.title;
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      if (!fileId) img.src = isSafeImage(src) ? src : "";
      else {
        img.dataset.loading = "";
        loadImageUrl(fileId).then(
          (url) => {
            delete img.dataset.loading;
            img.src = url;
          },
          () => {
            delete img.dataset.loading;
            img.dataset.failed = "";
          },
        );
      }
      return { dom: img };
    };
  },
});

/**
 * The library takes a picture that is alone on its line out of its paragraph, as if pictures were blocks. Here they are
 * inline, so two such lines would be read back as one. This keeps the paragraph.
 */
const NoteKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) => {
      if (extension.name !== "paragraph") return extension;
      const read = (extension as Node).config.parseMarkdown;
      return (extension as Node).extend({
        parseMarkdown: (token, helpers) => {
          const tokens = token.tokens ?? [];
          if (tokens.length === 1 && tokens[0]?.type === "image") return helpers.createNode("paragraph", undefined, helpers.parseInline(tokens));
          return read ? read.call({ ...this, parent: undefined }, token, helpers) : helpers.createNode("paragraph", undefined, helpers.parseInline(tokens));
        },
      });
    });
  },
});

/** Code block whose fence is longer than any run of backticks inside the code, so the code can never close it early. */
const NoteCodeBlock = CodeBlock.configure({ defaultLanguage: null }).extend({
  renderMarkdown: (node, h) => {
    const language = (node.attrs?.language as string | null | undefined) ?? "";
    const code = node.content ? h.renderChildren(node.content) : "";
    const longest = Math.max(0, ...(code.match(/^ {0,3}`{3,}/gm) ?? []).map((run) => run.trim().length));
    const fence = "`".repeat(Math.max(3, longest + 1));
    return `${fence}${language}\n${code}\n${fence}`;
  },
});

/** The Markdown extension, with text encoded by encodeText (no "&gt;" in notes) on its manager. */
const SafeMarkdown = Markdown.configure({ indentation: { style: "space", size: 2 } }).extend({
  onBeforeCreate(props) {
    this.parent?.(props);
    // The manager's methods are private in its typings; the library calls them as this.encodeTextForMarkdown.
    const manager = this.editor.markdown as unknown as TextEncodingManager | undefined;
    if (manager) manager.encodeTextForMarkdown = (text, node, parent) => encodeText(manager, text, node, parent);
  },
});

/** Links: http, https and mailto only. A link with any other address is read as its plain text. */
const SafeLink = Link.configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: false,
  isAllowedUri: (url) => isSafeLink(url),
  HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
}).extend({
  parseMarkdown: (token, helpers) => {
    const inner = helpers.parseInline(token.tokens || []);
    return isSafeLink(String(token.href ?? "")) ? helpers.applyMark("link", inner, { href: token.href, title: token.title || null }) : inner;
  },
});

function shortcuts(onLinkShortcut?: () => void) {
  return Extension.create({
    name: "bbShortcuts",
    addKeyboardShortcuts() {
      return {
        "Mod-k": () => {
          if (!onLinkShortcut) return false;
          onLinkShortcut();
          return true;
        },
        // Strike is Mod-Shift-s in the library; the plan asks for Mod-Shift-x.
        "Mod-Shift-x": () => this.editor.commands.toggleStrike(),
        // Underline does not exist in notes: swallow Mod-U so the browser does not underline.
        "Mod-u": () => true,
      };
    },
  });
}

/** Extensions per mode. "note" is the full set. A compact "chat" set is added later by reusing the pieces here. */
export function createExtensions({ mode, placeholder, onLinkShortcut }: ExtensionOptions): AnyExtension[] {
  void mode;
  return [
    NoteKit.configure({
      underline: false,
      heading: { levels: [1, 2, 3, 4, 5, 6], HTMLAttributes: { class: "bb-mdoc__h" } },
      codeBlock: false,
      link: false,
    }),
    SafeLink,
    NoteCodeBlock,
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    SafeImage,
    Placeholder.configure({ placeholder: placeholder ?? "" }),
    SafeMarkdown,
    shortcuts(onLinkShortcut),
  ];
}
