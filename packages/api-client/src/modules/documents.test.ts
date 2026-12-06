import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DocumentFields } from "@big-brain/types";
import { serializeLineItems } from "@big-brain/shared";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { DOCUMENT_TYPES, documentTitle, holderInitials, mockDocumentViewLog, resetMockDocuments, validateDocumentFields } from "./documents";
import { defaultIssuedCategory } from "./documents-hub";

const api = createApiClient({ mode: "mock" });

const as = (viewerId: string) => setMockSettings({ viewerId });

const SALARY_FIELDS: DocumentFields = {
  position: "Software Developer",
  joiningDate: "2025-03-02",
  monthlySalary: 75_000_00,
  purpose: "Visa application",
};

beforeEach(() => {
  resetMockDocuments();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

describe("documents: who sees what", () => {
  it("shows a Member only their own issued documents and uploads, never drafts", async () => {
    const mine = await api.documents.mine();
    expect(mine.documents.length).toBeGreaterThan(0);
    expect(mine.documents.every((d) => d.person?.id === "usr_misbah" && d.status !== "draft")).toBe(true);
    expect(mine.uploads.every((u) => u.owner.id === "usr_misbah")).toBe(true);
  });

  it("refuses the Hub, issuing and other people's documents to Members", async () => {
    await expect(api.documents.hub()).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.documents.issue({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: SALARY_FIELDS })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.documents.get("doc_s05")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.documents.get("doc_s03")).resolves.toMatchObject({ id: "doc_s03", viewAudited: false });
  });

  it("gives Admins and Superadmins the whole Hub, filtered on the server", async () => {
    as("usr_farhan");
    const all = await api.documents.hub();
    expect(all.some((d) => d.entityId === "lab")).toBe(true);
    expect(all.some((d) => d.status === "draft")).toBe(true);
    const lab = await api.documents.hub({ entity: "lab" });
    expect(lab.length).toBeGreaterThan(0);
    expect(lab.every((d) => d.entityId === "lab")).toBe(true);
    const revoked = await api.documents.hub({ status: "revoked" });
    expect(revoked.map((d) => d.referenceNumber)).toEqual(["BMS/HR/2026/0124"]);
    const search = await api.documents.hub({ q: "misbah" });
    expect(search.every((d) => d.person?.name === "Misbah Khan")).toBe(true);
    as("usr_tanvir");
    await expect(api.documents.hub({ type: "payslip" })).resolves.toHaveLength(3);
  });

  it("writes an audit entry when an Admin opens someone else's document", async () => {
    as("usr_farhan");
    const doc = await api.documents.get("doc_s03");
    expect(doc.viewAudited).toBe(true);
    expect(mockDocumentViewLog()).toEqual([expect.objectContaining({ documentId: "doc_s03", viewerId: "usr_farhan" })]);
    await api.documents.get("doc_s11"); // his own NOC
    expect(mockDocumentViewLog()).toHaveLength(1);
  });
});

describe("documents: issuing", () => {
  beforeEach(() => as("usr_farhan"));

  it("prefills from the profile and Finance records", async () => {
    const prefill = await api.documents.prefill({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah" });
    expect(prefill.fields).toEqual({ position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00 });
    expect(prefill.signatory.name).toBe("Tanvir Hasan");
  });

  it("assigns the next reference number per entity and year", async () => {
    const year = new Date().getUTCFullYear();
    const prefill = await api.documents.prefill({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah" });
    const first = await api.documents.issue({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: SALARY_FIELDS });
    expect(first.referenceNumber).toBe(prefill.nextReferenceNumber);
    expect(first.status).toBe("issued");
    expect(first.issuedBy?.id).toBe("usr_farhan");
    const second = await api.documents.issue({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: SALARY_FIELDS });
    const seq = (ref: string | null) => Number(ref?.split("/").at(-1));
    expect(seq(second.referenceNumber)).toBe(seq(first.referenceNumber) + 1);
    if (year === 2026) {
      // One sequence per entity and year, shared by every department: the seeds end at BMS/SAL/2026/0144 and BML/ADM/2026/0033.
      expect(first.referenceNumber).toBe("BMS/HR/2026/0145");
      const lab = await api.documents.issue({ typeId: "salary-certificate", entityId: "lab", personId: "usr_ayesha", fields: SALARY_FIELDS });
      expect(lab.referenceNumber).toBe("BML/HR/2026/0034");
    }
  });

  it("refuses missing or malformed fields with a message per field", async () => {
    const error = await api.documents
      .issue({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: { position: "Developer", monthlySalary: 12.5 } })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("invalid_input");
    expect((error as ApiError).details.fields).toMatchObject({ joiningDate: expect.any(String), monthlySalary: expect.any(String), purpose: expect.any(String) });
  });

  it("saves a draft at any step, then issues it in place", async () => {
    const draft = await api.documents.saveDraft({ typeId: "noc", fields: {} });
    expect(draft).toMatchObject({ status: "draft", entityId: null, person: null, referenceNumber: null });
    const updated = await api.documents.saveDraft({ id: draft.id, typeId: "noc", entityId: "lab", personId: "usr_nadia", fields: { position: "Research Assistant" } });
    expect(updated.person?.id).toBe("usr_nadia");
    const issued = await api.documents.issue({
      draftId: draft.id,
      typeId: "noc",
      entityId: "lab",
      personId: "usr_nadia",
      fields: { position: "Research Assistant", purpose: "Travel to Kathmandu for a field workshop." },
    });
    expect(issued.id).toBe(draft.id);
    expect(issued.referenceNumber).toMatch(/^BML\/HR\/\d{4}\/\d{4}$/);
    await expect(api.documents.saveDraft({ id: draft.id, typeId: "noc", fields: {} })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("discards drafts without deleting them, so Undo can restore them", async () => {
    await api.documents.discardDraft("doc_s12");
    expect((await api.documents.hub()).some((d) => d.id === "doc_s12")).toBe(false);
    await api.documents.restoreDraft("doc_s12");
    expect((await api.documents.hub()).some((d) => d.id === "doc_s12")).toBe(true);
  });
});

describe("documents: revoking and verifying", () => {
  it("verifies a genuine document with the holder's initials only", async () => {
    const result = await api.documents.verify("bms/hr/2026/0137");
    expect(result).toMatchObject({ valid: true, status: "issued", typeName: "Salary certificate", entityName: "Big-Matrix Solutions", holderInitials: "M. K." });
    expect(JSON.stringify(result)).not.toContain("Misbah");
  });

  it("returns null for an unknown reference", async () => {
    await expect(api.documents.verify("BMS/HR/2026/9999")).resolves.toBeNull();
  });

  it("revokes with a reason, and the verify page then says revoked", async () => {
    as("usr_tanvir");
    await expect(api.documents.revoke("doc_s04", "short")).rejects.toMatchObject({ code: "invalid_input" });
    const revoked = await api.documents.revoke("doc_s04", "Issued to the wrong bank branch.");
    expect(revoked).toMatchObject({ status: "revoked", revokedReason: "Issued to the wrong bank branch.", revokedBy: expect.objectContaining({ id: "usr_tanvir" }) });
    await expect(api.documents.verify("BMS/HR/2026/0137")).resolves.toMatchObject({ valid: false, status: "revoked" });
    await expect(api.documents.revoke("doc_s04", "Issued to the wrong bank branch.")).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("keeps uploads private to their owner", async () => {
    const upload = await api.documents.upload({ title: "Passport", kind: "other", fileName: "passport.pdf", size: 900_000, mimeType: "application/pdf" });
    expect(upload.owner.id).toBe("usr_misbah");
    as("usr_ayesha");
    expect((await api.documents.mine()).uploads.some((u) => u.id === upload.id)).toBe(false);
  });

  it("writes initials without titles", () => {
    expect(holderInitials("Dr Monir Uddin")).toBe("M. U.");
    expect(holderInitials("Nadia Karim")).toBe("N. K.");
  });

  it("follows the empty and error scenarios", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.documents.mine()).resolves.toEqual({ documents: [], uploads: [], projectFiles: [] });
    setMockSettings({ scenario: "error" });
    await expect(api.documents.verify("BMS/HR/2026/0137")).rejects.toMatchObject({ code: "server_error" });
  });
});

const INVOICE_FIELDS: DocumentFields = {
  clientName: "Delta Clinic Ltd",
  dueDate: "2026-12-31",
  subject: "Patient appointment system, milestone 3",
  items: serializeLineItems([
    { description: "Milestone 3", unit: "milestone", quantity: 1, unitPrice: 2_00_000_00 },
    { description: "Support hours", unit: "hour", quantity: 2.5, unitPrice: 2_000_00 },
  ]),
  vatRate: 15,
  "t:closing": "Thank you for your business.",
  "o:vat": 1,
};

const typeOf = (id: string) => DOCUMENT_TYPES.find((t) => t.id === id)!;

describe("documents: types not tied to a person", () => {
  beforeEach(() => as("usr_farhan"));

  it("has all 26 types, each person type without a party field and each other type with one", () => {
    expect(DOCUMENT_TYPES).toHaveLength(26);
    for (const type of DOCUMENT_TYPES) {
      if (type.subject === "none") expect(type.fields.some((f) => f.id === type.partyField)).toBe(true);
      else expect(type.partyField).toBeUndefined();
    }
  });

  it("prefills without a person: empty fields, the next reference and the signatory", async () => {
    const prefill = await api.documents.prefill({ typeId: "invoice", entityId: "solutions" });
    expect(prefill.fields).toEqual({});
    expect(prefill.signatory).toEqual({ name: "Tanvir Hasan", title: "Chief Operating Officer" });
    expect(prefill.nextReferenceNumber).toMatch(/^BMS\/SAL\/\d{4}\/\d{4}$/);
    const lab = await api.documents.prefill({ typeId: "purchase-order", entityId: "lab", personId: null });
    expect(lab.nextReferenceNumber).toMatch(/^BML\/PRC\/\d{4}\/\d{4}$/);
  });

  it("still needs a person to prefill or issue a person type", async () => {
    await expect(api.documents.prefill({ typeId: "salary-certificate", entityId: "solutions" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.documents.issue({ typeId: "salary-certificate", entityId: "solutions", fields: SALARY_FIELDS })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("refuses an entity without a template: purchase orders are Lab only, work orders Company only", async () => {
    await expect(api.documents.prefill({ typeId: "purchase-order", entityId: "solutions" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.documents.issue({ typeId: "work-order", entityId: "lab", fields: {} })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("issues an invoice with no person, titled with the client, in the shared sequence", async () => {
    const prefill = await api.documents.prefill({ typeId: "invoice", entityId: "solutions" });
    const invoice = await api.documents.issue({ typeId: "invoice", entityId: "solutions", fields: INVOICE_FIELDS });
    expect(invoice).toMatchObject({ status: "issued", person: null, title: "Invoice, Delta Clinic Ltd", typeName: "Invoice", referenceNumber: prefill.nextReferenceNumber });
    expect(invoice.fields["t:closing"]).toBe("Thank you for your business.");
    if (new Date().getUTCFullYear() === 2026) expect(invoice.referenceNumber).toBe("BMS/SAL/2026/0145");

    // A person sent along with a type not tied to a person is ignored.
    const voucher = await api.documents.issue({
      typeId: "payment-voucher",
      entityId: "solutions",
      personId: "usr_misbah",
      fields: { payee: "Linkup Networks Ltd", accountHead: "Equipment", items: INVOICE_FIELDS.items!, paymentMode: "Cheque" },
    });
    expect(voucher.person).toBeNull();
    const seq = (ref: string | null) => Number(ref?.split("/").at(-1));
    expect(seq(voucher.referenceNumber)).toBe(seq(invoice.referenceNumber) + 1);
    expect(voucher.referenceNumber).toMatch(/^BMS\/FIN\//);

    // Nobody finds it under My documents.
    as("usr_misbah");
    expect((await api.documents.mine()).documents.some((d) => d.id === voucher.id)).toBe(false);
    await expect(api.documents.get(voucher.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("saves a draft of a type not tied to a person without a person", async () => {
    const draft = await api.documents.saveDraft({ typeId: "quotation", entityId: "lab", personId: "usr_nadia", fields: { clientName: "Green Delta Insurance" } });
    expect(draft).toMatchObject({ status: "draft", person: null, title: "Quotation, Green Delta Insurance" });
  });

  it("finds documents by their party in the Hub", async () => {
    const found = await api.documents.hub({ q: "delta clinic" });
    expect(found.map((d) => d.id)).toEqual(["doc_s15"]);
    const page = await api.documents.hubItems({ q: "Techno Scientific" });
    expect(page.items.map((i) => i.id)).toEqual(["doc_l07"]);
    expect(page.items[0]).toMatchObject({ counterparty: "Techno Scientific Supplies Ltd", categoryId: "cat_procurement", person: null });
  });

  it("verifies a document with no person by the party's initials", async () => {
    await expect(api.documents.verify("BMS/SAL/2026/0144")).resolves.toMatchObject({ valid: true, typeName: "Invoice", holderInitials: "D. C. L." });
    await expect(api.documents.verify("BML/ADM/2026/0033")).resolves.toMatchObject({ valid: true, holderInitials: "S. R." });
  });

  it("titles documents: payslips by month, other types by party, person types by name", () => {
    expect(documentTitle(typeOf("payslip"), { payMonth: "2026-10" })).toBe("Payslip, October 2026");
    expect(documentTitle(typeOf("invoice"), { clientName: "  Delta   Clinic " })).toBe("Invoice, Delta Clinic");
    expect(documentTitle(typeOf("invoice"), {})).toBe("Invoice");
    expect(documentTitle(typeOf("office-order"), { addressedTo: "All staff" })).toBe("Office order, All staff");
    expect(documentTitle(typeOf("promotion-letter"), { position: "Researcher" })).toBe("Promotion letter");
  });

  it("files issued documents by type", () => {
    expect(defaultIssuedCategory("salary-increment-letter")).toBe("cat_hr_letters");
    expect(defaultIssuedCategory("payslip")).toBe("cat_payroll");
    expect(defaultIssuedCategory("money-receipt")).toBe("cat_finance");
    expect(defaultIssuedCategory("cash-advance-requisition")).toBe("cat_finance");
    expect(defaultIssuedCategory("purchase-requisition")).toBe("cat_procurement");
    expect(defaultIssuedCategory("quotation")).toBe("cat_sales");
    expect(defaultIssuedCategory("office-order")).toBe("cat_administration");
    expect(defaultIssuedCategory("certificate-of-participation")).toBe("cat_administration");
  });
});

describe("documents: field checks for the new kinds", () => {
  const invoice = typeOf("invoice");

  it("checks line items", () => {
    expect(validateDocumentFields(invoice, INVOICE_FIELDS)).toEqual({});
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, items: "" }).items).toBe("Add at least one item.");
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, items: "not json" }).items).toBe("Add the items as a list.");
    const tooMany = serializeLineItems(Array.from({ length: 31 }, (_, i) => ({ description: `Item ${i + 1}`, unit: "pcs", quantity: 1, unitPrice: 100 })));
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, items: tooMany }).items).toBe("Use at most 30 items.");
    const badQty = serializeLineItems([{ description: "Cable", unit: "m", quantity: 1.234, unitPrice: 100 }]);
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, items: badQty }).items).toMatch(/two decimals/);
  });

  it("checks numbers and choices", () => {
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, vatRate: 7.5 })).toEqual({});
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, vatRate: -1 }).vatRate).toBeDefined();
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, vatRate: "15" }).vatRate).toBeDefined();
    const receipt = typeOf("money-receipt");
    const fields = { receivedFrom: "Delta Clinic Ltd", amount: 50_000_00, against: "Invoice BMS/SAL/2026/0144", receivedOn: "2026-11-20", paymentMode: "Cheque" };
    expect(validateDocumentFields(receipt, fields)).toEqual({});
    expect(validateDocumentFields(receipt, { ...fields, paymentMode: "Bitcoin" }).paymentMode).toBe("Choose the payment mode from the list.");
    expect(validateDocumentFields(receipt, { ...fields, paymentMode: "" }).paymentMode).toBe("Choose the payment mode.");
  });

  it("accepts the issuer's own wording and page options, within limits", () => {
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, "t:intro": "Please find our bill below.", "o:vat": 0, "o:nsuSeal": 1 })).toEqual({});
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, "t:intro": "x".repeat(2001) })["t:intro"]).toBeDefined();
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, "t:intro": 5 })["t:intro"]).toBeDefined();
    expect(validateDocumentFields(invoice, { ...INVOICE_FIELDS, "o:vat": 2 })["o:vat"]).toBe("Turn the option on or off.");
  });
});
