/**
 * A small PDF writer for downloaded documents: each A4 page is one JPEG of the rendered page, with
 * the page's text laid over it invisibly (text render mode 3) so the PDF can be searched and copied,
 * and link areas for the verify QR code. No dependency, so the download stays small and fast.
 */

export interface PdfText {
  /** Points from the left edge. */
  x: number;
  /** Points from the top edge to the baseline. */
  baseline: number;
  /** Font size in points. */
  size: number;
  /** Width in points the text covers on the image. */
  width: number;
  text: string;
}

export interface PdfLink {
  /** Rectangle in points from the top-left corner. */
  x: number;
  y: number;
  width: number;
  height: number;
  url: string;
}

export interface PdfPage {
  jpeg: Uint8Array;
  /** Image size in pixels. */
  imageWidth: number;
  imageHeight: number;
  text?: PdfText[];
  links?: PdfLink[];
}

export interface PdfInfo {
  title?: string;
  author?: string;
  subject?: string;
}

/** A4 in points. */
export const A4_PT = { width: 595.28, height: 841.89 } as const;

// Helvetica widths (thousandths of an em) for ASCII 32 to 126, from the standard AFM.
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584,
  584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278,
  278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584,
];

/** Text as WinAnsi-safe ASCII for the invisible layer: the taka sign becomes "Tk", accents are dropped. */
export function pdfSafeText(input: string): string {
  return input
    .replace(/৳/g, "Tk ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/[·•]/g, "-")
    .replace(/[   ]/g, " ")
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "");
}

export function helveticaWidth(text: string, size: number): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) units += HELVETICA[text.charCodeAt(i) - 32] ?? 556;
  return (units * size) / 1000;
}

function pdfString(text: string): string {
  return `(${text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")})`;
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();

function textOps(items: PdfText[], pageHeight: number): string {
  const out: string[] = ["BT", "3 Tr"];
  for (const item of items) {
    const text = pdfSafeText(item.text).trim();
    if (!text || item.size <= 0) continue;
    const natural = helveticaWidth(text, item.size);
    const scale = natural > 0 ? Math.max(10, Math.min(400, (item.width / natural) * 100)) : 100;
    out.push(`/F1 ${n(item.size)} Tf ${n(scale)} Tz 1 0 0 1 ${n(item.x)} ${n(pageHeight - item.baseline)} Tm ${pdfString(text)} Tj`);
  }
  out.push("ET");
  return out.join("\n");
}

const encoder = new TextEncoder();

/** Builds the PDF file. Pages are A4 unless the image says otherwise; the image fills the page. */
export function buildPdf(pages: PdfPage[], info: PdfInfo = {}): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    length += bytes.length;
  };
  const write = (s: string) => push(encoder.encode(s));
  const object = (id: number, body: string | (() => void)) => {
    offsets[id] = length;
    write(`${id} 0 obj\n`);
    if (typeof body === "string") write(body);
    else body();
    write("\nendobj\n");
  };

  // Object numbers: 1 catalog, 2 pages, 3 font, 4 info, then 3 per page (page, content, image) and its links.
  const pageIds: number[] = [];
  let next = 5;
  const plan = pages.map((page) => {
    const ids = { page: next, content: next + 1, image: next + 2, links: [] as number[] };
    next += 3;
    for (let i = 0; i < (page.links?.length ?? 0); i++) ids.links.push(next++);
    pageIds.push(ids.page);
    return ids;
  });

  write("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const infoEntries = [
    info.title ? `/Title ${pdfString(pdfSafeText(info.title))}` : "",
    info.author ? `/Author ${pdfString(pdfSafeText(info.author))}` : "",
    info.subject ? `/Subject ${pdfString(pdfSafeText(info.subject))}` : "",
    "/Producer (Big-Matrix Ops)",
  ].filter(Boolean);
  object(4, `<< ${infoEntries.join(" ")} >>`);

  pages.forEach((page, i) => {
    const ids = plan[i]!;
    const { width, height } = A4_PT;
    const annots = ids.links.length ? ` /Annots [${ids.links.map((id) => `${id} 0 R`).join(" ")}]` : "";
    object(
      ids.page,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> /XObject << /Im0 ${ids.image} 0 R >> >> /Contents ${ids.content} 0 R${annots} >>`,
    );
    const content = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q\n${textOps(page.text ?? [], height)}`;
    const contentBytes = encoder.encode(content);
    object(ids.content, () => {
      write(`<< /Length ${contentBytes.length} >>\nstream\n`);
      push(contentBytes);
      write("\nendstream");
    });
    object(ids.image, () => {
      write(
        `<< /Type /XObject /Subtype /Image /Width ${page.imageWidth} /Height ${page.imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      );
      push(page.jpeg);
      write("\nendstream");
    });
    (page.links ?? []).forEach((link, j) => {
      const x1 = link.x;
      const y1 = height - link.y - link.height;
      object(
        ids.links[j]!,
        `<< /Type /Annot /Subtype /Link /Rect [${n(x1)} ${n(y1)} ${n(x1 + link.width)} ${n(y1 + link.height)}] /Border [0 0 0] /A << /S /URI /URI ${pdfString(pdfSafeText(link.url))} >> >>`,
      );
    });
  });

  const xref = length;
  const count = next;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id++) table += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
  write(table);
  write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
