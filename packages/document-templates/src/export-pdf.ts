import { toCanvas } from "html-to-image";
import { A4_PT, buildPdf, type PdfLink, type PdfText } from "./pdf-writer";

/**
 * Turns a rendered document page (`.bbdoc-page`) into a PDF file in the browser: the page is drawn
 * to a canvas at about 288 dpi, saved as JPEG, and the page's text is laid over it invisibly so the
 * PDF can be searched and copied. Nothing is sent to the server (decision 0005), and no print
 * dialog opens.
 */

const FAMILIES = ["Inter", "Inter Tight", "JetBrains Mono", "Noto Sans Bengali"];
let fontCss: Promise<string> | null = null;

async function toDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Only the fonts documents use, inlined once. Embedding every font on the page would be slow. */
function documentFontCss(): Promise<string> {
  fontCss ??= (async () => {
    const rules: CSSFontFaceRule[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let list: CSSRuleList;
      try {
        list = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(list)) {
        if (rule instanceof CSSFontFaceRule) {
          const family = rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim();
          if (FAMILIES.includes(family)) rules.push(rule);
        }
      }
    }
    const out = await Promise.all(
      rules.map(async (rule) => {
        const base = rule.parentStyleSheet?.href ?? document.baseURI;
        let css = rule.cssText;
        const urls = Array.from(css.matchAll(/url\((["']?)([^"')]+)\1\)/g)).map((m) => m[2]!);
        for (const url of urls) {
          if (url.startsWith("data:")) continue;
          try {
            css = css.split(url).join(await toDataUrl(new URL(url, base).href));
          } catch {
            return "";
          }
        }
        return css;
      }),
    );
    return out.filter(Boolean).join("\n");
  })();
  return fontCss;
}

/** Words of the page grouped into lines, with their positions in points. */
function collectText(page: HTMLElement, pxToPt: number): PdfText[] {
  const origin = page.getBoundingClientRect();
  const lines: PdfText[] = [];
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    const parent = node.parentElement;
    if (!parent || !text.trim()) continue;
    // Only hidden parts of the page itself are skipped; the off-screen host around it may be aria-hidden.
    const hidden = parent.closest("style,script,[aria-hidden='true'],.bbdoc-watermark");
    if (hidden && page.contains(hidden)) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === "hidden" || style.display === "none") continue;
    const size = parseFloat(style.fontSize) * pxToPt;
    let current: PdfText | null = null;
    const re = /\S+/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (r.width === 0) continue;
      const x = (r.left - origin.left) * pxToPt;
      const baseline = (r.bottom - origin.top) * pxToPt - size * 0.22;
      const right = (r.right - origin.left) * pxToPt;
      if (current && Math.abs(current.baseline - baseline) < size * 0.3) {
        current.text += ` ${m[0]}`;
        current.width = right - current.x;
      } else {
        current = { x, baseline, size, width: right - x, text: m[0] };
        lines.push(current);
      }
    }
  }
  return lines;
}

function collectLinks(page: HTMLElement, pxToPt: number): PdfLink[] {
  const origin = page.getBoundingClientRect();
  return Array.from(page.querySelectorAll<HTMLElement>("[data-pdf-link]")).map((el) => {
    const r = el.getBoundingClientRect();
    return {
      x: (r.left - origin.left) * pxToPt,
      y: (r.top - origin.top) * pxToPt,
      width: r.width * pxToPt,
      height: r.height * pxToPt,
      url: el.dataset.pdfLink ?? "",
    };
  });
}

async function imagesReady(page: HTMLElement): Promise<void> {
  await Promise.all(
    Array.from(page.querySelectorAll("img")).map((img) =>
      img.complete ? img.decode().catch(() => undefined) : new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          }),
    ),
  );
}

export interface PdfOptions {
  title?: string;
  author?: string;
  /** Canvas pixels per CSS pixel. 3 gives about 288 dpi. */
  pixelRatio?: number;
}

/** A rendered `.bbdoc-page` element (at actual size, not scaled) as PDF bytes. */
export async function pageToPdf(page: HTMLElement, options: PdfOptions = {}): Promise<Uint8Array> {
  await document.fonts.ready;
  await imagesReady(page);
  const width = page.offsetWidth;
  const height = page.offsetHeight;
  const pxToPt = A4_PT.width / width;
  const canvas = await toCanvas(page, {
    pixelRatio: options.pixelRatio ?? 3,
    width,
    height,
    backgroundColor: "#ffffff",
    fontEmbedCSS: await documentFontCss(),
    style: { transform: "none", margin: "0", boxShadow: "none" },
  });
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not draw the page"))), "image/jpeg", 0.9));
  const jpeg = new Uint8Array(await blob.arrayBuffer());
  return buildPdf(
    [{ jpeg, imageWidth: canvas.width, imageHeight: canvas.height, text: collectText(page, pxToPt), links: collectLinks(page, pxToPt) }],
    { title: options.title, author: options.author },
  );
}

/** Saves bytes as a file through a hidden link, so the browser downloads it instead of opening it. */
export function saveFile(bytes: Uint8Array, fileName: string, type = "application/pdf"): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** "BMS/HR/2026/0137" and "Salary certificate" -> "Salary certificate BMS-HR-2026-0137.pdf". */
export function pdfFileName(title: string, reference: string | null): string {
  const base = [title, reference?.replace(/\//g, "-")].filter(Boolean).join(" ");
  return `${base.replace(/[\\/:*?"<>|]+/g, "-").trim() || "Document"}.pdf`;
}
