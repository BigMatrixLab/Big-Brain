import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DocumentPage, verifyHost } from "./document-page";
import { formatLetterDate, formatMonth } from "./format";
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

describe("document page", () => {
  it("renders the letterhead, body, signature and footer", () => {
    const html = renderToStaticMarkup(<DocumentPage data={base} />);
    expect(html).toContain("Big-Matrix Solutions");
    expect(html).toContain("BMS/HR/2026/0137");
    expect(html).toContain("৳75,000.00");
    expect(html).toContain("2 March 2025");
    expect(html).toContain("9 November 2026");
    expect(html).toContain("Tanvir Hasan");
    expect(html).toContain("brain.example/verify");
    expect(html).toContain('role="img"');
    expect(html).not.toContain("—");
  });

  it("marks drafts and revoked documents, and has no QR code before issue", () => {
    const draft = renderToStaticMarkup(<DocumentPage data={{ ...base, status: "draft", referenceNumber: null, verifyUrl: null }} />);
    expect(draft).toContain("Draft");
    expect(draft).toContain("QR code added when issued");
    const revoked = renderToStaticMarkup(<DocumentPage data={{ ...base, entityId: "lab", status: "revoked", revokedAt: "2026-11-10T04:00:00Z" }} />);
    expect(revoked).toContain("Big-Matrix R&amp;D Lab");
    expect(revoked).toContain("revoked on 10 November 2026");
  });

  it("has a layout for every type that renders without throwing", () => {
    for (const typeId of Object.keys(DOCUMENT_LAYOUTS) as Array<keyof typeof DOCUMENT_LAYOUTS>) {
      const html = renderToStaticMarkup(<DocumentPage data={{ ...base, typeId, typeName: typeId, fields: {} }} />);
      expect(html.length).toBeGreaterThan(500);
    }
  });
});

describe("helpers", () => {
  it("formats letter dates in Dhaka time", () => {
    expect(formatLetterDate("2026-11-18")).toBe("18 November 2026");
    // 20:00 UTC on 17 Nov is 02:00 on 18 Nov in Dhaka.
    expect(formatLetterDate("2026-11-17T20:00:00Z")).toBe("18 November 2026");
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
