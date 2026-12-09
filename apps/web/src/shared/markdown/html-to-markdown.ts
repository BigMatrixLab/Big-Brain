export { isMarkdownFile, NOTE_FILE_MAX_BYTES } from "./markdown-files";

const FORMATTING = /<(h[1-6]|ul|ol|li|table|strong|b|em|i|a|blockquote|pre|del|s|hr)[\s>/]/i;
const SKIP = new Set(["script", "style", "head", "meta", "link", "title", "noscript", "template", "svg", "iframe"]);

interface Ctx {
  /** True inside a table cell or heading, where block output must stay on one line. */
  flat: boolean;
}

function escapeText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/([*`[\]])/g, "\\$1").replace(/(^|\W)_|_(?=\W|$)/g, (m) => m.replace("_", "\\_"));
}

function fenceFor(code: string): string {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((s) => s.length));
  return "`".repeat(Math.max(3, longest + 1));
}

function isNormalWeight(el: Element): boolean {
  return /font-weight\s*:\s*(normal|400)/i.test(el.getAttribute("style") ?? "");
}

function wrap(mark: string, inner: string): string {
  const trimmed = inner.trim();
  if (!trimmed) return inner;
  const lead = inner.match(/^\s*/)![0];
  const trail = inner.match(/\s*$/)![0];
  return `${lead}${mark}${trimmed}${mark}${trail}`;
}

function inline(node: Node, ctx: Ctx): string {
  if (node.nodeType === 3) return escapeText((node.textContent ?? "").replace(/\s+/g, " "));
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (SKIP.has(tag)) return "";
  const inner = () => Array.from(el.childNodes).map((c) => inline(c, ctx)).join("");
  switch (tag) {
    case "br":
      return ctx.flat ? " " : "  \n";
    case "strong":
    case "b":
      return isNormalWeight(el) ? inner() : wrap("**", inner());
    case "em":
    case "i":
      return wrap("*", inner());
    case "del":
    case "s":
    case "strike":
      return wrap("~~", inner());
    case "code": {
      const text = el.textContent ?? "";
      if (!text) return "";
      const tick = "`".repeat(Math.max(0, ...(text.match(/`+/g) ?? []).map((s) => s.length)) + 1);
      return `${tick}${text.startsWith("`") || text.endsWith("`") ? ` ${text} ` : text}${tick}`;
    }
    case "a": {
      const href = el.getAttribute("href") ?? "";
      const text = inner();
      return href && text.trim() ? `[${text.trim()}](${href.replace(/\)/g, "%29").replace(/ /g, "%20")})` : text;
    }
    case "img": {
      const src = el.getAttribute("src") ?? "";
      return src && !src.startsWith("data:") ? `![${(el.getAttribute("alt") ?? "").replace(/[[\]]/g, "")}](${src})` : "";
    }
    default:
      return inner();
  }
}

const BLOCK_TAGS = new Set(["p", "div", "section", "article", "main", "header", "footer", "aside", "nav", "figure", "figcaption", "details", "summary", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "table", "hr", "dl", "dd", "dt"]);

function blocks(parent: Node, ctx: Ctx): string[] {
  const out: string[] = [];
  let run = "";
  const flush = () => {
    const text = run.replace(/[ \t]+\n/g, (m) => (m.startsWith("  ") ? m : "\n")).trim();
    if (text) out.push(text);
    run = "";
  };
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 3) {
      run += inline(child, ctx);
      continue;
    }
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag)) continue;
    if (!BLOCK_TAGS.has(tag)) {
      run += inline(el, ctx);
      continue;
    }
    flush();
    out.push(...block(el, tag, ctx));
  }
  flush();
  return out;
}

function listBlock(el: Element, ordered: boolean, ctx: Ctx): string {
  const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === "li");
  const start = ordered ? Number(el.getAttribute("start")) || 1 : 1;
  return items
    .map((li, i) => {
      const marker = ordered ? `${start + i}. ` : "- ";
      const parts = blocks(li, ctx);
      const pad = " ".repeat(marker.length);
      const body = parts.join("\n").split("\n").map((line, n) => (n === 0 ? line : line ? pad + line : line)).join("\n");
      return `${marker}${body}`.trimEnd();
    })
    .join("\n");
}

function tableBlock(el: Element): string {
  const rows = Array.from(el.querySelectorAll("tr")).map((tr) =>
    Array.from(tr.children)
      .filter((c) => /^(td|th)$/i.test(c.tagName))
      .map((cell) => Array.from(cell.childNodes).map((c) => inline(c, { flat: true })).join("").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim()),
  ).filter((r) => r.length > 0);
  if (rows.length === 0) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const fill = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  const [head, ...rest] = rows;
  return [fill(head!), `| ${Array.from({ length: width }, () => "---").join(" | ")} |`, ...rest.map(fill)].join("\n");
}

function block(el: Element, tag: string, ctx: Ctx): string[] {
  switch (tag) {
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
      const text = Array.from(el.childNodes).map((c) => inline(c, { flat: true })).join("").replace(/\s+/g, " ").trim();
      return text ? [`${"#".repeat(Number(tag[1]))} ${text}`] : [];
    }
    case "ul": case "ol": {
      const text = listBlock(el, tag === "ol", ctx);
      return text ? [text] : [];
    }
    case "blockquote": {
      const text = blocks(el, ctx).join("\n\n");
      return text ? [text.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n")] : [];
    }
    case "pre": {
      const code = (el.textContent ?? "").replace(/\n+$/, "");
      const lang = /language-([\w+-]+)/.exec(el.querySelector("code")?.getAttribute("class") ?? "")?.[1] ?? "";
      const fence = fenceFor(code);
      return [`${fence}${lang}\n${code}\n${fence}`];
    }
    case "table": {
      const text = tableBlock(el);
      return text ? [text] : [];
    }
    case "hr":
      return ["---"];
    default:
      return blocks(el, ctx);
  }
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Turns pasted clipboard data into Markdown. Rich HTML with real formatting is converted;
 * plain text (including text that is already Markdown) is returned unchanged.
 */
export function pasteToMarkdown(clipboard: { text: string; html?: string }): string {
  const html = clipboard.html;
  if (!html || !FORMATTING.test(html) || typeof DOMParser === "undefined") return clipboard.text;
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const markdown = blocks(doc.body, { flat: false }).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!markdown) return clipboard.text;
    // Wrappers such as Google Docs' <b font-weight:normal> add no formatting: keep the original text.
    if (normalize(markdown) === normalize(clipboard.text)) return clipboard.text;
    return markdown;
  } catch {
    return clipboard.text;
  }
}
