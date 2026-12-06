import { schema } from "@big-brain/db";
import type { DocumentPrefill, DocumentRecord, DocumentType, DocumentVerification, HubItemsPage, MyDocuments, SearchResult, UploadedDocument } from "@big-brain/types";
import { serializeLineItems } from "@big-brain/shared";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const REF = /^BMS\/HR\/(\d{4})\/(\d{4})$/;
const draftBody = { typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah" };
const salaryFields = { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Visa application" };

async function issueNew(as = "usr_farhan", personId = "usr_misbah"): Promise<DocumentRecord> {
  const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as, body: { ...draftBody, personId, fields: salaryFields } });
  return json<DocumentRecord>("POST", `/api/v1/documents/${draft.id}/issue`, { as, body: { fields: salaryFields } });
}

describe("document hub", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(documentsSeed);
  });

  it("shows a Member only their own issued documents and uploads", async () => {
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_misbah" });
    expect(mine.documents.map((d) => d.id).sort()).toEqual(["doc_s01", "doc_s02", "doc_s03", "doc_s04"]);
    expect(mine.documents.every((d) => d.person?.id === "usr_misbah" && d.status !== "draft")).toBe(true);
    expect(mine.documents[0]?.id).toBe("doc_s04");
    expect(mine.uploads).toHaveLength(3);

    // Karim has an issued and a revoked document plus a draft; the draft never shows.
    const karim = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_karim" });
    expect(karim.documents.map((d) => d.status).sort()).toEqual(["issued", "revoked"]);
  });

  it("keeps drafts and other people's documents from a Member", async () => {
    expect((await call("GET", "/api/v1/documents/doc_s05", { as: "usr_misbah" })).status).toBe(404);
    expect((await call("GET", "/api/v1/documents/doc_s12", { as: "usr_karim" })).status).toBe(404);
    expect((await call("GET", "/api/v1/documents", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/document-types", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("POST", "/api/v1/documents", { as: "usr_misbah", body: { ...draftBody, fields: {} } })).status).toBe(403);
    const own = await json<DocumentRecord>("GET", "/api/v1/documents/doc_s04", { as: "usr_misbah" });
    expect(own.viewAudited).toBeUndefined();
    expect(own.referenceNumber).toBe("BMS/HR/2026/0137");
  });

  it("lets an Admin see everything and audits opening someone else's document", async () => {
    const hub = await json<DocumentRecord[]>("GET", "/api/v1/documents", { as: "usr_farhan" });
    expect(hub).toHaveLength(25);
    expect(hub.filter((d) => d.status === "draft")).toHaveLength(3);
    const lab = await json<DocumentRecord[]>("GET", "/api/v1/documents?entity=lab&status=issued", { as: "usr_farhan" });
    expect(lab.length).toBeGreaterThan(0);
    expect(lab.every((d) => d.entityId === "lab")).toBe(true);
    const found = await json<DocumentRecord[]>("GET", "/api/v1/documents?q=BML%2FHR%2F2026%2F0030", { as: "usr_farhan" });
    expect(found.map((d) => d.id)).toEqual(["doc_l05"]);

    const viewed = await json<DocumentRecord>("GET", "/api/v1/documents/doc_s04", { as: "usr_farhan" });
    expect(viewed.viewAudited).toBe(true);
    const rows = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "document.viewed")).all();
    expect(rows.filter((r) => r.targetId === "doc_s04" && r.actorId === "usr_farhan")).toHaveLength(1);

    // Farhan's own document is not an audited view.
    const own = await json<DocumentRecord>("GET", "/api/v1/documents/doc_s11", { as: "usr_farhan" });
    expect(own.viewAudited).toBeUndefined();
  });

  it("lists the document types for Admins", async () => {
    const types = await json<Array<{ id: string; fields: unknown[] }>>("GET", "/api/v1/document-types", { as: "usr_farhan" });
    expect(types).toHaveLength(26);
    expect(types[0]?.id).toBe("offer-letter");
  });

  it("prefills from the profile and audits it", async () => {
    const result = await json<DocumentPrefill>("POST", "/api/v1/documents/prefill", {
      as: "usr_farhan",
      body: { typeId: "appointment-letter", entityId: "solutions", personId: "usr_misbah" },
    });
    expect(result.fields.position).toBe("Software Developer");
    expect(result.fields.joiningDate).toBe("2025-03-02");
    expect(result.nextReferenceNumber).toMatch(REF);
    expect(result.signatory).toEqual({ name: "Tanvir Hasan", title: "Chief Operating Officer" });
    const rows = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, "usr_misbah")).all();
    expect(rows.some((r) => r.action === "document.viewed" && r.actorId === "usr_farhan")).toBe(true);
  });

  it("issues with sequential references, locks the document and notifies the person", async () => {
    const first = await issueNew();
    const second = await issueNew();
    const a = first.referenceNumber?.match(REF);
    const b = second.referenceNumber?.match(REF);
    expect(a && b).toBeTruthy();
    expect(Number(b?.[2])).toBe(Number(a?.[2]) + 1);
    expect(first).toMatchObject({ status: "issued", entityId: "solutions", signatory: { name: "Tanvir Hasan" }, issuedBy: { id: "usr_farhan" } });

    // Locked: PATCH and a second issue are conflicts, and an issued document cannot be discarded.
    expect((await call("PATCH", `/api/v1/documents/${first.id}`, { as: "usr_farhan", body: { ...draftBody, fields: salaryFields } })).status).toBe(409);
    expect((await call("POST", `/api/v1/documents/${first.id}/issue`, { as: "usr_farhan", body: {} })).status).toBe(409);
    expect((await call("DELETE", `/api/v1/documents/${first.id}`, { as: "usr_farhan" })).status).toBe(400);

    const row = await db().select().from(schema.documents).where(eq(schema.documents.id, first.id)).get();
    expect(row?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.issueOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, first.id)).all();
    expect(audit.map((r) => r.action)).toEqual(["document.issued"]);
    const history = await db().select().from(schema.documentHistory).where(eq(schema.documentHistory.documentId, first.id)).all();
    expect(history.map((h) => h.action).sort()).toEqual(["created", "issued"]);
    const notes = await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_misbah")).all();
    expect(notes.some((n) => n.kind === "document_issued" && n.payload.body === `Reference ${first.referenceNumber}`)).toBe(true);
    const outbox = await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "misbah@big-matrix.com")).all();
    expect(outbox.length).toBeGreaterThan(0);

    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_misbah" });
    expect(mine.documents.some((d) => d.id === first.id)).toBe(true);
  });

  it("rejects an incomplete document with a message per field", async () => {
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: "usr_farhan", body: { ...draftBody, fields: { position: "Developer" } } });
    const res = await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: "usr_farhan", body: {} });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; details: { fields: Record<string, string> } } };
    expect(body.error.code).toBe("invalid_input");
    expect(Object.keys(body.error.details.fields).sort()).toEqual(["joiningDate", "monthlySalary", "purpose"]);
    // The draft is still a draft and can be saved again.
    const saved = await json<DocumentRecord>("PATCH", `/api/v1/documents/${draft.id}`, { as: "usr_farhan", body: { ...draftBody, fields: salaryFields } });
    expect(saved.status).toBe("draft");
  });

  it("discards and restores a draft", async () => {
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: "usr_farhan", body: { ...draftBody, fields: {} } });
    expect((await call("DELETE", `/api/v1/documents/${draft.id}`, { as: "usr_farhan" })).status).toBe(204);
    const drafts = await json<DocumentRecord[]>("GET", "/api/v1/documents?status=draft", { as: "usr_farhan" });
    expect(drafts.some((d) => d.id === draft.id)).toBe(false);
    const back = await json<DocumentRecord>("POST", `/api/v1/documents/${draft.id}/restore`, { as: "usr_farhan" });
    expect(back.status).toBe("draft");
  });

  it("revokes for good, with a reason, and audits it", async () => {
    const doc = await issueNew("usr_farhan", "usr_nadia");
    expect((await call("POST", `/api/v1/documents/${doc.id}/revoke`, { as: "usr_misbah", body: { reason: "Wrong salary printed" } })).status).toBe(403);
    expect((await call("POST", `/api/v1/documents/${doc.id}/revoke`, { as: "usr_farhan", body: { reason: "too short" } })).status).toBe(400);
    const revoked = await json<DocumentRecord>("POST", `/api/v1/documents/${doc.id}/revoke`, {
      as: "usr_farhan",
      body: { reason: "Wrong salary printed on it." },
    });
    expect(revoked).toMatchObject({ status: "revoked", revokedReason: "Wrong salary printed on it.", revokedBy: { id: "usr_farhan" } });
    expect((await call("POST", `/api/v1/documents/${doc.id}/revoke`, { as: "usr_farhan", body: { reason: "Trying to do it again" } })).status).toBe(400);
    expect((await call("PATCH", `/api/v1/documents/${doc.id}`, { as: "usr_farhan", body: { ...draftBody, fields: salaryFields } })).status).toBe(409);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, doc.id)).all();
    expect(audit.map((r) => r.action).sort()).toEqual(["document.issued", "document.revoked"]);
    const verify = await json<DocumentVerification>("GET", `/api/v1/verify/${encodeURIComponent(doc.referenceNumber ?? "")}`);
    expect(verify).toMatchObject({ valid: false, status: "revoked" });
  });

  it("verifies publicly with initials only, and unknown is not_found", async () => {
    const res = await call("GET", `/api/v1/verify/${encodeURIComponent("BMS/HR/2026/0137")}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      referenceNumber: "BMS/HR/2026/0137",
      valid: true,
      status: "issued",
      typeName: "Salary certificate",
      entityId: "solutions",
      entityName: "Big-Matrix Solutions",
      issuedAt: "2026-11-09T06:20:00.000Z",
      holderInitials: "M. K.",
      revokedAt: null,
    });
    expect(text).not.toMatch(/Misbah|Khan|75000|Home loan|monthlySalary/);

    const lower = await json<DocumentVerification>("GET", `/api/v1/verify/${encodeURIComponent("bms/hr/2026/0137")}`);
    expect(lower.valid).toBe(true);
    const revoked = await json<DocumentVerification>("GET", `/api/v1/verify/${encodeURIComponent("BMS/HR/2026/0124")}`);
    expect(revoked).toMatchObject({ valid: false, status: "revoked", holderInitials: "A. K." });

    const missing = await call("GET", `/api/v1/verify/${encodeURIComponent("BMS/HR/2026/9999")}`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: { code: "not_found" } });
    expect((await call("GET", "/api/v1/verify/null")).status).toBe(404);
  });

  it("rate limits verify per IP", async () => {
    const headers = { "cf-connecting-ip": "203.0.113.9" };
    let last = 200;
    for (let i = 0; i < 62; i++) last = (await call("GET", "/api/v1/verify/BMS%2FHR%2F2026%2F9999", { headers })).status;
    expect(last).toBe(429);
    // Another IP is not affected.
    expect((await call("GET", "/api/v1/verify/BMS%2FHR%2F2026%2F9999", { headers: { "cf-connecting-ip": "203.0.113.10" } })).status).toBe(404);
  });

  it("lets a person add an upload to their own folder", async () => {
    const body = { title: "Passport", kind: "other", fileName: "passport.pdf", size: 1200, mimeType: "application/pdf" };
    const saved = await json<UploadedDocument & { uploadUrl: string; fileId: string }>("POST", "/api/v1/me/documents/uploads", { as: "usr_nadia", body });
    expect(saved).toMatchObject({ title: "Passport", kind: "other", fileName: "passport.pdf", owner: { id: "usr_nadia" } });
    expect(saved.uploadUrl).toContain("/api/v1/files/");
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_nadia" });
    expect(mine.uploads.map((u) => u.id)).toContain(saved.id);
    // Another Member cannot read it; the owner can.
    expect((await call("GET", `/api/v1/documents/uploads/${saved.id}/url`, { as: "usr_misbah" })).status).toBe(404);
    expect((await call("GET", `/api/v1/documents/uploads/${saved.id}/url`, { as: "usr_nadia" })).status).toBe(200);
    expect((await call("GET", `/api/v1/files/${saved.fileId}/url`, { as: "usr_misbah" })).status).toBe(404);
    expect((await call("POST", "/api/v1/me/documents/uploads", { as: "usr_nadia", body: { ...body, size: 20 * 1024 * 1024 } })).status).toBe(400);
    expect((await call("POST", "/api/v1/me/documents/uploads", { as: "usr_nadia", body: { ...body, title: " " } })).status).toBe(400);
  });
});

// ---------- Types not tied to a person (subject "none") ----------

const MEMBER = "usr_misbah";
const ADMIN = "usr_farhan";
const SUPER = "usr_tanvir";

const invoiceFields = {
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
const invoiceDraft = { typeId: "invoice", entityId: "solutions", fields: invoiceFields };
const seqOf = (ref: string | null) => Number(ref?.split("/").at(-1));

describe("document hub: types not tied to a person", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(documentsSeed);
  });

  it("lists every type with its subject and party field", async () => {
    const types = await json<DocumentType[]>("GET", "/api/v1/document-types", { as: SUPER });
    expect(types.find((t) => t.id === "invoice")).toMatchObject({ subject: "none", partyField: "clientName", department: "SAL", entityIds: ["solutions", "lab"] });
    expect(types.find((t) => t.id === "purchase-order")).toMatchObject({ subject: "none", partyField: "vendor", department: "PRC", entityIds: ["lab"] });
    expect(types.find((t) => t.id === "promotion-letter")).toMatchObject({ subject: "person" });
    expect(types.find((t) => t.id === "promotion-letter")?.partyField).toBeUndefined();
  });

  it("prefills without a person for Admins and Superadmins, never for Members", async () => {
    const body = { typeId: "invoice", entityId: "solutions" };
    expect((await call("POST", "/api/v1/documents/prefill", { as: MEMBER, body })).status).toBe(403);
    const admin = await json<DocumentPrefill>("POST", "/api/v1/documents/prefill", { as: ADMIN, body });
    expect(admin.fields).toEqual({});
    expect(admin.nextReferenceNumber).toMatch(/^BMS\/SAL\/\d{4}\/\d{4}$/);
    expect(admin.signatory).toEqual({ name: "Tanvir Hasan", title: "Chief Operating Officer" });
    const lab = await json<DocumentPrefill>("POST", "/api/v1/documents/prefill", { as: SUPER, body: { typeId: "purchase-order", entityId: "lab", personId: null } });
    expect(lab.nextReferenceNumber).toMatch(/^BML\/PRC\/\d{4}\/\d{4}$/);
    expect(lab.signatory.name).toBe("Dr Monir Uddin");
    // Purchase orders are Lab only; a person type still needs a person.
    expect((await call("POST", "/api/v1/documents/prefill", { as: ADMIN, body: { typeId: "purchase-order", entityId: "solutions" } })).status).toBe(400);
    expect((await call("POST", "/api/v1/documents/prefill", { as: ADMIN, body: { typeId: "salary-certificate", entityId: "solutions" } })).status).toBe(400);
  });

  it("keeps Members from drafting or issuing one", async () => {
    expect((await call("POST", "/api/v1/documents", { as: MEMBER, body: invoiceDraft })).status).toBe(403);
    expect((await call("POST", "/api/v1/documents/doc_s16/issue", { as: MEMBER, body: {} })).status).toBe(403);
    expect((await call("GET", "/api/v1/documents/doc_s15", { as: MEMBER })).status).toBe(404);
  });

  it("lets an Admin issue an invoice with no person: party title, no notification, audited", async () => {
    // A person sent with a type not tied to a person is dropped.
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: ADMIN, body: { ...invoiceDraft, personId: MEMBER } });
    expect(draft).toMatchObject({ status: "draft", person: null, title: "Invoice, Delta Clinic Ltd" });
    const issued = await json<DocumentRecord>("POST", `/api/v1/documents/${draft.id}/issue`, { as: ADMIN, body: { fields: invoiceFields } });
    expect(issued).toMatchObject({ status: "issued", person: null, title: "Invoice, Delta Clinic Ltd", typeName: "Invoice", signatory: { name: "Tanvir Hasan" } });
    expect(issued.referenceNumber).toMatch(/^BMS\/SAL\/\d{4}\/\d{4}$/);
    expect(issued.fields).toMatchObject({ "t:closing": "Thank you for your business.", "o:vat": 1, vatRate: 15 });

    const row = await db().select().from(schema.documents).where(eq(schema.documents.id, issued.id)).get();
    expect(row).toMatchObject({ subjectUserId: null, clientName: "Delta Clinic Ltd", status: "issued" });
    expect(row?.sha256).toMatch(/^[0-9a-f]{64}$/);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, issued.id)).all();
    expect(audit.map((r) => [r.action, r.details])).toEqual([["document.issued", "Issued for Delta Clinic Ltd"]]);
    const notes = await db().select().from(schema.notifications).where(eq(schema.notifications.kind, "document_issued")).all();
    expect(notes.some((n) => n.payload.body === `Reference ${issued.referenceNumber}`)).toBe(false);

    // Admins open it without an audited view: it is nobody's personal document.
    const opened = await json<DocumentRecord>("GET", `/api/v1/documents/${issued.id}`, { as: ADMIN });
    expect(opened.viewAudited).toBeUndefined();
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: MEMBER });
    expect(mine.documents.some((d) => d.id === issued.id)).toBe(false);
  });

  it("lets a Superadmin issue the office order draft in the shared sequence", async () => {
    const before = await json<DocumentPrefill>("POST", "/api/v1/documents/prefill", { as: SUPER, body: { typeId: "office-order", entityId: "solutions" } });
    const issued = await json<DocumentRecord>("POST", "/api/v1/documents/doc_s16/issue", { as: SUPER, body: {} });
    expect(issued).toMatchObject({ status: "issued", person: null, title: "Office order, All staff, Big-Matrix Solutions Ltd.", issuedBy: { id: SUPER } });
    expect(issued.referenceNumber).toBe(before.nextReferenceNumber);
    expect(issued.referenceNumber).toMatch(/^BMS\/ADM\//);
    // The next HR letter continues the same counter.
    const next = await issueNew(SUPER);
    expect(seqOf(next.referenceNumber)).toBe(seqOf(issued.referenceNumber) + 1);
  });

  it("rejects a type for an entity without its template, and incomplete items", async () => {
    expect((await call("POST", "/api/v1/documents", { as: ADMIN, body: { typeId: "work-order", entityId: "lab", fields: {} } })).status).toBe(400);
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: ADMIN, body: { ...invoiceDraft, fields: { ...invoiceFields, items: "[]", "o:vat": 3 } } });
    const res = await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: ADMIN, body: {} });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { details: { fields: Record<string, string> } } };
    expect(body.error.details.fields).toEqual({ items: "Add at least one item.", "o:vat": "Turn the option on or off." });
  });

  it("limits field values: 16,000 characters each and 200 keys", async () => {
    const long = { ...invoiceDraft, fields: { ...invoiceFields, subject: "x".repeat(16_001) } };
    expect((await call("POST", "/api/v1/documents", { as: ADMIN, body: long })).status).toBe(400);
    const many = { ...invoiceDraft, fields: Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`t:k${i}`, "x"])) };
    expect((await call("POST", "/api/v1/documents", { as: ADMIN, body: many })).status).toBe(400);
    // Thirty full rows of items fit.
    const rows = Array.from({ length: 30 }, (_, i) => ({ description: `${"Item ".repeat(55)}${i}`, unit: "pcs", quantity: 1, unitPrice: 100 }));
    const full = { ...invoiceDraft, fields: { ...invoiceFields, items: serializeLineItems(rows) } };
    expect((await call("POST", "/api/v1/documents", { as: ADMIN, body: full })).status).toBe(200);
  });

  it("finds them by party in the Hub, the list and search, and files them by type", async () => {
    const list = await json<DocumentRecord[]>("GET", "/api/v1/documents?q=techno%20scientific", { as: ADMIN });
    expect(list.map((d) => d.id)).toEqual(["doc_l07"]);
    const page = await json<HubItemsPage>("GET", "/api/v1/hub/items?q=Banani%20Properties&kind=issued", { as: ADMIN });
    expect(page.items.map((i) => i.id)).toEqual(["doc_s13"]);
    expect(page.items[0]).toMatchObject({ counterparty: "Banani Properties Ltd", categoryId: "cat_finance", person: null });
    const all = await json<HubItemsPage>("GET", "/api/v1/hub/items?limit=100&kind=issued", { as: SUPER });
    const category = (id: string) => all.items.find((i) => i.id === id)?.categoryId;
    expect([category("doc_s14"), category("doc_s15"), category("doc_l07"), category("doc_l08"), category("doc_l09")]).toEqual([
      "cat_procurement",
      "cat_sales",
      "cat_procurement",
      "cat_hr_letters",
      "cat_administration",
    ]);
    const found = await json<SearchResult[]>("GET", `/api/v1/search?q=${encodeURIComponent("Linkup Networks")}`, { as: ADMIN });
    expect(found.filter((r) => r.kind === "document")).toEqual([expect.objectContaining({ id: "doc_s14", title: "Work order, Linkup Networks Ltd", subtitle: "BMS/PRC/2026/0143" })]);
    // A Member's search never shows them.
    const member = await json<SearchResult[]>("GET", `/api/v1/search?q=${encodeURIComponent("Linkup Networks")}`, { as: MEMBER });
    expect(member.filter((r) => r.kind === "document")).toEqual([]);
  });

  it("verifies one publicly with the party's initials only", async () => {
    const res = await call("GET", `/api/v1/verify/${encodeURIComponent("BMS/SAL/2026/0144")}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ valid: true, status: "issued", typeName: "Invoice", holderInitials: "D. C. L.", entityId: "solutions" });
    expect(text).not.toMatch(/Delta|Clinic|milestone/i);
    const lab = await json<DocumentVerification>("GET", `/api/v1/verify/${encodeURIComponent("BML/ADM/2026/0033")}`);
    expect(lab).toMatchObject({ valid: true, typeName: "Certificate of participation", holderInitials: "S. R." });
  });

  it("keeps the seeded issue history and audit trail of a promotion letter for the person", async () => {
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_tahmina" });
    expect(mine.documents.map((d) => d.id)).toContain("doc_l08");
    const rows = await db()
      .select()
      .from(schema.documentHistory)
      .where(and(eq(schema.documentHistory.documentId, "doc_l08"), eq(schema.documentHistory.action, "issued")))
      .all();
    expect(rows).toHaveLength(1);
  });
});
