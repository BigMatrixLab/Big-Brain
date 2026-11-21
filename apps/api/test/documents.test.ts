import { schema } from "@big-brain/db";
import type { DocumentPrefill, DocumentRecord, DocumentVerification, MyDocuments, PersonAccount, UploadedDocument } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { call, db, json, seedModule, seedPeople, sessionFor } from "./helpers";

const REF = /^BMS\/HR\/(\d{4})\/(\d{4})$/;
const draftBody = { typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah" };
const salaryFields = { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Visa application" };

async function issueNew(as = "usr_tanvir", personId = "usr_misbah"): Promise<DocumentRecord> {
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
    expect(hub).toHaveLength(18);
    expect(hub.filter((d) => d.status === "draft")).toHaveLength(2);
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
    expect(types).toHaveLength(9);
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
    expect(first).toMatchObject({ status: "issued", entityId: "solutions", signatory: { name: "Tanvir Hasan" }, issuedBy: { id: "usr_tanvir" } });

    // Locked: PATCH and a second issue are conflicts, and an issued document cannot be discarded.
    expect((await call("PATCH", `/api/v1/documents/${first.id}`, { as: "usr_tanvir", body: { ...draftBody, fields: salaryFields } })).status).toBe(409);
    expect((await call("POST", `/api/v1/documents/${first.id}/issue`, { as: "usr_tanvir", body: {} })).status).toBe(409);
    expect((await call("DELETE", `/api/v1/documents/${first.id}`, { as: "usr_tanvir" })).status).toBe(400);

    const row = await db().select().from(schema.documents).where(eq(schema.documents.id, first.id)).get();
    expect(row?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.issueOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, first.id)).all();
    expect(audit.map((r) => r.action)).toEqual(["document.issued"]);
    const history = await db().select().from(schema.documentHistory).where(eq(schema.documentHistory.documentId, first.id)).all();
    expect(history.map((h) => h.action).sort()).toEqual(["created", "issued"]);
    const notes = await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_misbah")).all();
    expect(notes.some((n) => n.kind === "document_issued" && n.payload.body === `Reference ${first.referenceNumber}`)).toBe(true);
    // The Documents page is gone: the notification opens Settings, Documents.
    expect(notes.find((n) => n.payload.body === `Reference ${first.referenceNumber}`)?.payload.link).toBe("/settings/?tab=documents");
    const outbox = await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "misbah@big-matrix.com")).all();
    expect(outbox.length).toBeGreaterThan(0);

    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_misbah" });
    expect(mine.documents.some((d) => d.id === first.id)).toBe(true);
  });

  it("rejects an incomplete document with a message per field", async () => {
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: "usr_tanvir", body: { ...draftBody, fields: { position: "Developer" } } });
    const res = await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: "usr_tanvir", body: {} });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; details: { fields: Record<string, string> } } };
    expect(body.error.code).toBe("invalid_input");
    expect(Object.keys(body.error.details.fields).sort()).toEqual(["joiningDate", "monthlySalary", "purpose"]);
    // The draft is still a draft and can be saved again.
    const saved = await json<DocumentRecord>("PATCH", `/api/v1/documents/${draft.id}`, { as: "usr_tanvir", body: { ...draftBody, fields: salaryFields } });
    expect(saved.status).toBe("draft");
  });

  it("discards and restores a draft", async () => {
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: "usr_tanvir", body: { ...draftBody, fields: {} } });
    expect((await call("DELETE", `/api/v1/documents/${draft.id}`, { as: "usr_tanvir" })).status).toBe(204);
    const drafts = await json<DocumentRecord[]>("GET", "/api/v1/documents?status=draft", { as: "usr_tanvir" });
    expect(drafts.some((d) => d.id === draft.id)).toBe(false);
    const back = await json<DocumentRecord>("POST", `/api/v1/documents/${draft.id}/restore`, { as: "usr_tanvir" });
    expect(back.status).toBe("draft");
  });

  it("revokes for good, with a reason, and audits it", async () => {
    const doc = await issueNew("usr_tanvir", "usr_nadia");
    expect((await call("POST", `/api/v1/documents/${doc.id}/revoke`, { as: "usr_misbah", body: { reason: "Wrong salary printed" } })).status).toBe(403);
    expect((await call("POST", `/api/v1/documents/${doc.id}/revoke`, { as: "usr_tanvir", body: { reason: "too short" } })).status).toBe(400);
    const revoked = await json<DocumentRecord>("POST", `/api/v1/documents/${doc.id}/revoke`, {
      as: "usr_tanvir",
      body: { reason: "Wrong salary printed on it." },
    });
    expect(revoked).toMatchObject({ status: "revoked", revokedReason: "Wrong salary printed on it.", revokedBy: { id: "usr_tanvir" } });
    expect((await call("POST", `/api/v1/documents/${doc.id}/revoke`, { as: "usr_tanvir", body: { reason: "Trying to do it again" } })).status).toBe(400);
    expect((await call("PATCH", `/api/v1/documents/${doc.id}`, { as: "usr_tanvir", body: { ...draftBody, fields: salaryFields } })).status).toBe(409);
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

  it("holds an invite email for the offer letter, then sends it with the letter's reference", async () => {
    const cookie = await sessionFor("usr_tanvir");
    const input = { name: "Sabbir Hossain", email: "sabbir.offer@big-matrix.com", roleId: "role_software_developer", level: "member", entityIds: ["solutions"], sendEmail: false };
    const person = await json<PersonAccount>("POST", "/api/v1/invites", { cookie, body: input });
    expect(person.status).toBe("invited");
    const mailsFor = () => db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "sabbir.offer@big-matrix.com")).all();
    expect(await mailsFor()).toHaveLength(0);

    const fields = { position: "Software Developer", startDate: "2026-12-01", monthlySalary: 50_000_00, probation: "3 months", reportingTo: "Farhan Mahmud", offerValidUntil: "2026-11-30" };
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { cookie, body: { typeId: "offer-letter", entityId: "solutions", personId: person.id, fields } });
    const letter = await json<DocumentRecord>("POST", `/api/v1/documents/${draft.id}/issue`, { cookie, body: { fields } });
    expect(letter.status).toBe("issued");
    // Someone who has not joined gets no email for the letter itself.
    expect(await mailsFor()).toHaveLength(0);

    await json<PersonAccount>("POST", `/api/v1/invites/${person.id}/resend`, { cookie });
    const mails = await mailsFor();
    expect(mails).toHaveLength(1);
    const text = (mails[0]?.payload as { text: string }).text;
    expect(text).toMatch(/\/invite\/\?token=/);
    expect(text).toContain(`offer letter (reference ${letter.referenceNumber})`);
    expect(text).toContain("/settings/?tab=documents");
  });
});

describe("salary documents are Superadmin only", () => {
  it("refuses an Admin preparing or issuing a salary certificate, and allows a Superadmin", async () => {
    expect((await call("POST", "/api/v1/documents", { as: "usr_farhan", body: { ...draftBody, fields: salaryFields } })).status).toBe(403);
    expect((await call("POST", "/api/v1/documents/prefill", { as: "usr_farhan", body: { typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah" } })).status).toBe(403);
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: "usr_tanvir", body: { ...draftBody, fields: salaryFields } });
    expect((await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: "usr_farhan", body: { fields: salaryFields } })).status).toBe(403);
    expect((await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: "usr_tanvir", body: { fields: salaryFields } })).status).toBe(200);
  });

  it("still lets an Admin prepare other documents", async () => {
    const res = await call("POST", "/api/v1/documents", { as: "usr_farhan", body: { typeId: "appointment-letter", entityId: "solutions", personId: "usr_misbah", fields: {} } });
    expect(res.status).toBe(200);
  });
});
