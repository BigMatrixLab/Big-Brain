import { describe, expect, it } from "vitest";
import { buildPdf, helveticaWidth, pdfSafeText } from "./pdf-writer";

const text = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

describe("pdf writer", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

  it("writes one A4 page with the image, invisible text and a link", () => {
    const pdf = text(
      buildPdf(
        [
          {
            jpeg,
            imageWidth: 2381,
            imageHeight: 3368,
            text: [{ x: 60, baseline: 150, size: 10, width: 80, text: "Salary (৳75,000.00)" }],
            links: [{ x: 60, y: 700, width: 48, height: 48, url: "https://brain.example/verify/?ref=BMS%2FHR" }],
          },
        ],
        { title: "Salary certificate" },
      ),
    );
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("/MediaBox [0 0 595.28 841.89]");
    expect(pdf).toContain("/Filter /DCTDecode");
    expect(pdf).toContain("3 Tr");
    expect(pdf).toContain("(Salary \\(Tk 75,000.00\\)) Tj");
    expect(pdf).toContain("/URI (https://brain.example/verify/?ref=BMS%2FHR)");
    expect(pdf).toContain("/Title (Salary certificate)");
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("points the cross-reference table at each object", () => {
    const bytes = buildPdf([{ jpeg, imageWidth: 10, imageHeight: 14 }]);
    const pdf = text(bytes);
    const start = Number(pdf.match(/startxref\n(\d+)/)?.[1]);
    expect(pdf.slice(start, start + 4)).toBe("xref");
    const offsets = pdf.slice(start).split("\n").slice(3).filter((l) => / n $/.test(l)).map((l) => Number(l.slice(0, 10)));
    offsets.forEach((offset, i) => expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it("keeps the invisible text to characters Helvetica has", () => {
    expect(pdfSafeText("Big-Matrix R&D Lab · NSU “quoted” café")).toBe('Big-Matrix R&D Lab - NSU "quoted" cafe');
    expect(helveticaWidth("ab", 10)).toBeCloseTo(11.12);
  });
});
