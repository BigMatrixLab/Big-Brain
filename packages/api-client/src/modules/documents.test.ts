import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DocumentFields } from "@big-brain/types";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { holderInitials, mockDocumentViewLog, resetMockDocuments } from "./documents";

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
  // Salary certificates are Superadmin only (owner, 2026-11-21).
  beforeEach(() => as("usr_tanvir"));

  it("refuses an Admin a salary certificate but not other documents", async () => {
    as("usr_farhan");
    await expect(api.documents.prefill({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.documents.issue({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: SALARY_FIELDS })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.documents.prefill({ typeId: "appointment-letter", entityId: "solutions", personId: "usr_misbah" })).resolves.toBeTruthy();
  });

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
    expect(first.issuedBy?.id).toBe("usr_tanvir");
    const second = await api.documents.issue({ typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: SALARY_FIELDS });
    const seq = (ref: string | null) => Number(ref?.split("/").at(-1));
    expect(seq(second.referenceNumber)).toBe(seq(first.referenceNumber) + 1);
    if (year === 2026) {
      expect(first.referenceNumber).toBe("BMS/HR/2026/0142");
      const lab = await api.documents.issue({ typeId: "salary-certificate", entityId: "lab", personId: "usr_ayesha", fields: SALARY_FIELDS });
      expect(lab.referenceNumber).toBe("BML/HR/2026/0031");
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
    await expect(api.documents.mine()).resolves.toEqual({ documents: [], uploads: [] });
    setMockSettings({ scenario: "error" });
    await expect(api.documents.verify("BMS/HR/2026/0137")).rejects.toMatchObject({ code: "server_error" });
  });
});
