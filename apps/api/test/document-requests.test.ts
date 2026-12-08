import { schema } from "@big-brain/db";
import type { DocumentRecord, DocumentRequest, MyDocuments } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const MEMBER = "usr_misbah";
const ADMIN = "usr_farhan";
const fields = { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Visa application, Thai embassy" };

async function issueFor(request: DocumentRequest, as = ADMIN): Promise<Response> {
  const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as, body: { typeId: request.typeId, entityId: "solutions", personId: request.person.id, fields } });
  return call("POST", `/api/v1/documents/${draft.id}/issue`, { as, body: { fields, requestId: request.id } });
}

describe("document requests", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(documentsSeed);
  });

  it("lets a member ask for a certificate, tells the Admins, and keeps one waiting request per type", async () => {
    const asked = await json<DocumentRequest>("POST", "/api/v1/me/document-requests", { as: MEMBER, body: { typeId: "salary-certificate", purpose: "Visa application, Thai embassy" } });
    expect(asked).toMatchObject({ status: "pending", typeName: "Salary certificate", person: { id: MEMBER }, documentId: null });
    const again = await call("POST", "/api/v1/me/document-requests", { as: MEMBER, body: { typeId: "salary-certificate", purpose: "Another one" } });
    expect(again.status).toBe(409);
    // Only letters people may ask for.
    expect((await call("POST", "/api/v1/me/document-requests", { as: MEMBER, body: { typeId: "invoice", purpose: "Not mine to ask" } })).status).toBe(400);

    const notes = await db().select().from(schema.notifications).where(eq(schema.notifications.kind, "document_requested")).all();
    expect(notes.map((n) => n.userId)).toContain(ADMIN);
    expect(notes.map((n) => n.userId)).not.toContain(MEMBER);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, asked.id)).all();
    expect(audit.map((a) => a.action)).toEqual(["document.requested"]);

    // Members never see the Admins' list; Admins do.
    expect((await call("GET", "/api/v1/document-requests", { as: MEMBER })).status).toBe(403);
    const waiting = await json<DocumentRequest[]>("GET", "/api/v1/document-requests?status=pending", { as: ADMIN });
    expect(waiting.map((r) => r.id)).toContain(asked.id);
  });

  it("issues a request: the document lands in the person's documents and the request is closed with it", async () => {
    const [request] = (await json<DocumentRequest[]>("GET", "/api/v1/me/document-requests", { as: MEMBER })).filter((r) => r.status === "pending");
    if (!request) throw new Error("no request");
    // Not with another type or person, and not your own.
    const wrong = await json<DocumentRecord>("POST", "/api/v1/documents", { as: ADMIN, body: { typeId: "salary-certificate", entityId: "solutions", personId: "usr_nadia", fields } });
    expect((await call("POST", `/api/v1/documents/${wrong.id}/issue`, { as: ADMIN, body: { fields, requestId: request.id } })).status).toBe(400);

    const res = await issueFor(request);
    expect(res.status).toBe(200);
    const issued = (await res.json()) as DocumentRecord;
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: MEMBER });
    expect(mine.documents.map((d) => d.id)).toContain(issued.id);
    const after = (await json<DocumentRequest[]>("GET", "/api/v1/me/document-requests", { as: MEMBER })).find((r) => r.id === request.id);
    expect(after).toMatchObject({ status: "issued", documentId: issued.id, referenceNumber: issued.referenceNumber, decidedBy: { id: ADMIN } });
    // Issued once: asking to issue it again is refused.
    expect((await issueFor(request)).status).toBe(409);
  });

  it("declines with a reason the person is told, and lets them withdraw their own", async () => {
    const asked = await json<DocumentRequest>("POST", "/api/v1/me/document-requests", { as: MEMBER, body: { typeId: "noc", purpose: "Travel to Nepal", note: "Addressed to the embassy" } });
    expect((await call("POST", `/api/v1/document-requests/${asked.id}/decline`, { as: MEMBER, body: { reason: "Not allowed here" } })).status).toBe(403);
    expect((await call("POST", `/api/v1/document-requests/${asked.id}/decline`, { as: ADMIN, body: { reason: "no" } })).status).toBe(400);
    const declined = await json<DocumentRequest>("POST", `/api/v1/document-requests/${asked.id}/decline`, { as: ADMIN, body: { reason: "Ask with the travel dates, please." } });
    expect(declined).toMatchObject({ status: "declined", declineReason: "Ask with the travel dates, please.", decidedBy: { id: ADMIN } });
    const told = await db().select().from(schema.notifications).where(eq(schema.notifications.kind, "document_request_declined")).all();
    expect(told.some((n) => n.userId === MEMBER && n.payload.body === "Ask with the travel dates, please.")).toBe(true);

    const second = await json<DocumentRequest>("POST", "/api/v1/me/document-requests", { as: MEMBER, body: { typeId: "noc", purpose: "Travel to Nepal, 2 to 9 March" } });
    expect((await call("POST", `/api/v1/me/document-requests/${second.id}/withdraw`, { as: "usr_nadia" })).status).toBe(403);
    const withdrawn = await json<DocumentRequest>("POST", `/api/v1/me/document-requests/${second.id}/withdraw`, { as: MEMBER });
    expect(withdrawn).toMatchObject({ status: "withdrawn", decidedBy: null });
    expect((await call("POST", `/api/v1/document-requests/${second.id}/decline`, { as: ADMIN, body: { reason: "Too late now" } })).status).toBe(409);
  });

  it("does not let an Admin issue their own request", async () => {
    const own = await json<DocumentRequest>("POST", "/api/v1/me/document-requests", { as: ADMIN, body: { typeId: "salary-certificate", purpose: "Car loan" } });
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: ADMIN, body: { typeId: "salary-certificate", entityId: "solutions", personId: ADMIN, fields } });
    expect((await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: ADMIN, body: { fields, requestId: own.id } })).status).toBe(403);
    // Another Admin or Superadmin can.
    expect((await issueFor(own, "usr_tanvir")).status).toBe(200);
  });
});
