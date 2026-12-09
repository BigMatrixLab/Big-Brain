import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { serializeLineItems } from "@big-brain/shared";
import { DocumentPage, verifyHost } from "./document-page";
import type { DocumentEditor } from "./edit";
import { formatDocDate, formatMonth } from "./format";
import { DOCUMENT_LAYOUTS, payslipTotals } from "./layouts";
import type { DocumentRenderData } from "./letterhead-types";
import { qrPath } from "./qr-code";

const base: DocumentRenderData = {
  typeId: "salary-certificate",
  typeName: "Salary certificate",
  entityId: "solutions",
  personName: "Misbah Khan",
  fields: { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Home loan application" },
  referenceNumber: "BMS/HR/2026/0137",
  issuedAt: "2026-11-09T06:20:00Z",
  signatory: { name: "Tanvir Hasan", title: "Chief Operating Officer" },
  status: "issued",
  verifyUrl: "https://brain.example/verify/?ref=BMS%2FHR%2F2026%2F0137",
};

const html = (data: Partial<DocumentRenderData>, editor?: DocumentEditor) => renderToStaticMarkup(<DocumentPage data={{ ...base, ...data }} editor={editor} />);

const editor: DocumentEditor = { fieldDefs: [], setField: () => {} };

describe("document page", () => {
  it("renders the company letterhead, body, signature and verify row", () => {
    const out = html({});
    expect(out).toContain("solutions-logo.svg");
    expect(out).toContain("Pallabi, Mirpur, Dhaka - 1216");
    expect(out).toContain("contact@big-matrix.com");
    expect(out).toContain("Big-Matrix Solutions Ltd.");
    expect(out).toContain("BMS/HR/2026/0137");
    expect(out).toContain("৳75,000.00");
    expect(out).toContain("Sun 2 Mar 2025");
    expect(out).toContain("Mon 9 Nov 2026");
    expect(out).toContain("Tanvir Hasan");
    expect(out).toContain("brain.example/verify");
    expect(out).toContain('role="img"');
    expect(out).not.toContain("—");
    expect(out).not.toContain("nsu-seal");
  });

  it("puts the NSU seal on Lab documents unless it is turned off", () => {
    expect(html({ entityId: "lab" })).toContain("nsu-seal.png");
    expect(html({ entityId: "lab" })).toContain("SAC-1025, North South University");
    expect(html({ entityId: "lab", fields: { ...base.fields, "o:nsuSeal": 0 } })).not.toContain("nsu-seal.png");
  });

  it("prints the issuer's own wording in place of the template's", () => {
    const out = html({ fields: { ...base.fields, "t:title": "Salary and employment certificate", "t:p3": "" } });
    expect(out).toContain("Salary and employment certificate");
    expect(out).not.toContain("is not a guarantee of future employment");
  });

  it("marks drafts and revoked documents, and has no QR code before issue", () => {
    const draft = html({ status: "draft", referenceNumber: null, verifyUrl: null });
    expect(draft).toContain("Draft");
    expect(draft).toContain("QR code added when issued");
    const revoked = html({ entityId: "lab", status: "revoked", revokedAt: "2026-11-10T04:00:00Z" });
    expect(revoked).toContain("Big-Matrix R&amp;D Lab");
    expect(revoked).toContain("revoked on Tue 10 Nov 2026");
  });

  it("totals line items and adds VAT only when it is on", () => {
    const items = serializeLineItems([
      { description: "Discovery and design", unit: "day", quantity: 10, unitPrice: 12_000_00 },
      { description: "Testing", unit: "day", quantity: 2, unitPrice: 10_000_00 },
    ]);
    const fields = { clientName: "Delta Clinic", validUntil: "2026-12-27", subject: "Booking module", items, vatRate: 15 };
    const withVat = html({ typeId: "quotation", typeName: "Quotation", personName: "", fields });
    expect(withVat).toContain("৳1,40,000.00");
    expect(withVat).toContain("VAT (15%)");
    expect(withVat).toContain("৳21,000.00");
    expect(withVat).toContain("৳1,61,000.00");
    expect(withVat).toContain("Taka one lakh sixty-one thousand only");
    const noVat = html({ typeId: "quotation", typeName: "Quotation", personName: "", fields: { ...fields, "o:vat": 0 } });
    expect(noVat).not.toContain("VAT (15%)");
    expect(noVat).toContain("In BDT, VAT not included");
  });

  it("has a layout for every type that renders, read-only and as the edit form", () => {
    for (const typeId of Object.keys(DOCUMENT_LAYOUTS) as Array<keyof typeof DOCUMENT_LAYOUTS>) {
      for (const entityId of ["solutions", "lab"] as const) {
        expect(html({ typeId, typeName: typeId, entityId, fields: {} }).length).toBeGreaterThan(1500);
        const edit = html({ typeId, typeName: typeId, entityId, fields: {}, status: "preview" }, editor);
        expect(edit).toMatch(/contenteditable="plaintext-only"/i);
        expect(edit).toContain("bbdoc-page--editing");
      }
    }
  });

  it("shows field problems on the page in edit mode", () => {
    const out = html(
      { typeId: "offer-letter", typeName: "Offer letter", fields: {} },
      { fieldDefs: [{ id: "startDate", label: "Start date", kind: "date", required: true }], setField: () => {}, errors: { startDate: "Enter the start date." } },
    );
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('title="Enter the start date."');
    expect(out).toContain('type="date"');
  });
});

describe("signature image", () => {
  const sig = "data:image/png;base64,AAAA";
  const withSig = { signatory: { name: "Tanvir Hasan", title: "Chief Operating Officer", signatureUrl: sig } };

  it("draws the image above the name when signatureUrl is set", () => {
    const out = html(withSig);
    expect(out).toContain(`<img class="bbdoc-signature" src="${sig}" alt=""/>`);
    expect(out.indexOf("<img class=\"bbdoc-signature\"")).toBeLessThan(out.indexOf("<p class=\"bbdoc-sign-name\""));
    expect(out).toContain("Tanvir Hasan");
    expect(out).toContain("Chief Operating Officer");
  });

  it("draws nothing without it, and the markup is otherwise identical", () => {
    const plain = html({});
    expect(plain).not.toContain("<img class=\"bbdoc-signature\"");
    expect(html({ signatory: { ...base.signatory!, signatureUrl: null } })).toBe(plain);
    expect(html(withSig).replace(/<img class="bbdoc-signature"[^>]*>/g, "")).toBe(plain);
  });

  it("shows in the editor and in signer lines for every signing layout", () => {
    expect(html(withSig, editor)).toContain("<img class=\"bbdoc-signature\"");
    for (const typeId of Object.keys(DOCUMENT_LAYOUTS) as Array<keyof typeof DOCUMENT_LAYOUTS>) {
      const plain = html({ typeId, typeName: typeId, fields: {} });
      const signed = html({ typeId, typeName: typeId, fields: {}, ...withSig });
      expect(signed.replace(/<img class="bbdoc-signature"[^>]*>/g, "")).toBe(plain);
    }
  });
});

describe("helpers", () => {
  it("formats document dates in Dhaka time", () => {
    expect(formatDocDate("2026-11-18")).toBe("Wed 18 Nov 2026");
    // 20:00 UTC on 17 Nov is 02:00 on 18 Nov in Dhaka.
    expect(formatDocDate("2026-11-17T20:00:00Z")).toBe("Wed 18 Nov 2026");
    expect(formatMonth("2026-10")).toBe("October 2026");
  });

  it("totals a payslip in integer poisha", () => {
    expect(payslipTotals({ basic: 45_000_00, houseRent: 22_500_00, medical: 7_500_00, deductions: 2_500_00 })).toEqual({
      gross: 75_000_00,
      deductions: 2_500_00,
      net: 72_500_00,
    });
  });

  it("draws a square QR code with a quiet zone", () => {
    const { path, size } = qrPath("https://brain.example/verify/?ref=BMS%2FHR%2F2026%2F0137");
    expect(size).toBeGreaterThanOrEqual(25);
    expect(path.startsWith("M")).toBe(true);
  });

  it("shortens the verify URL for the footer", () => {
    expect(verifyHost("https://brain.example/verify/?ref=X")).toBe("brain.example/verify");
    expect(verifyHost(null)).toBeNull();
  });
});
