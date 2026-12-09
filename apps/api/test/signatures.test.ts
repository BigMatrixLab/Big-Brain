import { schema } from "@big-brain/db";
import type { DocumentRecord, DocumentSignerOption, MySignature } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const TANVIR = "usr_tanvir"; // COO, Superadmin
const MONIR = "usr_monir"; // CEO, Superadmin
const salaryFields = { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Visa application" };
const draftBody = { typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: salaryFields };

/** Upload a signature file for a person and return its id. */
async function uploadSignature(as: string, type = "image/png", size = 4): Promise<string> {
  const ticket = await json<{ fileId: string; uploadUrl: string }>("POST", "/api/v1/me/signature/upload-url", { as, body: { type, size } });
  const url = new URL(ticket.uploadUrl);
  expect((await call("PUT", url.pathname + url.search, { headers: { "content-type": type }, body: "abcd" })).status).toBe(200);
  return ticket.fileId;
}

async function issue(signatoryUserId?: string): Promise<DocumentRecord> {
  const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: "usr_farhan", body: draftBody });
  return json<DocumentRecord>("POST", `/api/v1/documents/${draft.id}/issue`, {
    as: "usr_farhan",
    body: { fields: salaryFields, ...(signatoryUserId ? { signatoryUserId } : {}) },
  });
}

describe("my signature", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(documentsSeed);
  });

  it("is for Superadmins only", async () => {
    for (const as of ["usr_misbah", "usr_farhan"]) {
      expect((await call("GET", "/api/v1/me/signature", { as })).status).toBe(403);
      expect((await call("POST", "/api/v1/me/signature/upload-url", { as, body: { type: "image/png", size: 4 } })).status).toBe(403);
      expect((await call("PUT", "/api/v1/me/signature", { as, body: { fileId: "x" } })).status).toBe(403);
      expect((await call("DELETE", "/api/v1/me/signature", { as })).status).toBe(403);
    }
    expect(await json<MySignature>("GET", "/api/v1/me/signature", { as: TANVIR })).toEqual({ fileId: null });
  });

  it("refuses the wrong type and a file over 1 MB", async () => {
    const gif = await call("POST", "/api/v1/me/signature/upload-url", { as: TANVIR, body: { type: "image/gif", size: 100 } });
    expect(gif.status).toBe(400);
    expect(JSON.stringify(await gif.json())).toContain("Choose a PNG, JPG or WebP signature under 1 MB.");
    expect((await call("POST", "/api/v1/me/signature/upload-url", { as: TANVIR, body: { type: "image/png", size: 1024 * 1024 + 1 } })).status).toBe(400);
  });

  it("sets, audits and clears the signature; another person's file is refused", async () => {
    const mine = await uploadSignature(TANVIR);
    // Not the caller's own upload.
    expect((await call("PUT", "/api/v1/me/signature", { as: MONIR, body: { fileId: mine } })).status).toBe(400);
    // An upload of another kind (a photo) is not a signature.
    const photo = await json<{ fileId: string; uploadUrl: string }>("POST", "/api/v1/me/avatar/upload-url", { as: TANVIR, body: { type: "image/png", size: 4 } });
    const url = new URL(photo.uploadUrl);
    await call("PUT", url.pathname + url.search, { headers: { "content-type": "image/png" }, body: "abcd" });
    expect((await call("PUT", "/api/v1/me/signature", { as: TANVIR, body: { fileId: photo.fileId } })).status).toBe(400);
    // Not finished uploading.
    const pending = await json<{ fileId: string }>("POST", "/api/v1/me/signature/upload-url", { as: TANVIR, body: { type: "image/png", size: 4 } });
    expect((await call("PUT", "/api/v1/me/signature", { as: TANVIR, body: { fileId: pending.fileId } })).status).toBe(400);

    expect(await json<MySignature>("PUT", "/api/v1/me/signature", { as: TANVIR, body: { fileId: mine } })).toEqual({ fileId: mine });
    expect(await json<MySignature>("GET", "/api/v1/me/signature", { as: TANVIR })).toEqual({ fileId: mine });
    // Every signed-in person can read it (it prints on documents).
    expect((await call("GET", `/api/v1/files/${mine}/url`, { as: "usr_misbah" })).status).toBe(200);

    const audits = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, TANVIR)).all();
    expect(audits.some((a) => a.details === "Set their signature")).toBe(true);

    expect(await json<MySignature>("DELETE", "/api/v1/me/signature", { as: TANVIR })).toEqual({ fileId: null });
    expect((await db().select().from(schema.files).where(eq(schema.files.id, mine)).get())?.id).toBe(mine);
  });
});

describe("document signers", () => {
  it("lists only active Superadmins with their role names, by name", async () => {
    await db().update(schema.users).set({ status: "deactivated" }).where(eq(schema.users.id, MONIR));
    const list = await json<DocumentSignerOption[]>("GET", "/api/v1/documents/signers", { as: "usr_farhan" });
    expect(list.map((s) => s.userId)).toEqual([TANVIR]);
    expect(list[0]?.title).toBe("COO");
    await db().update(schema.users).set({ status: "active" }).where(eq(schema.users.id, MONIR));
    const both = await json<DocumentSignerOption[]>("GET", "/api/v1/documents/signers", { as: "usr_farhan" });
    expect(both.map((s) => s.userId).sort()).toEqual([MONIR, TANVIR]);
    expect(both.map((s) => s.name)).toEqual([...both.map((s) => s.name)].sort((a, b) => a.localeCompare(b)));
    expect(both.find((s) => s.userId === MONIR)?.title).toBe("CEO");
    expect((await call("GET", "/api/v1/documents/signers", { as: "usr_misbah" })).status).toBe(403);
  });
});

describe("issuing with a signer", () => {
  it("snapshots name, role name and signature, and later changes do not alter the record", async () => {
    const fileId = await uploadSignature(TANVIR);
    await json("PUT", "/api/v1/me/signature", { as: TANVIR, body: { fileId } });
    const tanvir = await db().select().from(schema.users).where(eq(schema.users.id, TANVIR)).get();
    const issued = await issue(TANVIR);
    expect(issued.signatory).toEqual({ userId: TANVIR, name: tanvir?.name, title: "COO", signatureFileId: fileId });

    // The person is renamed, moves to another role and replaces the signature.
    const newFile = await uploadSignature(TANVIR);
    await json("PUT", "/api/v1/me/signature", { as: TANVIR, body: { fileId: newFile } });
    await db().update(schema.users).set({ name: "Renamed Person", roleId: "role_ceo" }).where(eq(schema.users.id, TANVIR));
    const again = await json<DocumentRecord>("GET", `/api/v1/documents/${issued.id}`, { as: "usr_farhan" });
    expect(again.signatory).toEqual({ userId: TANVIR, name: tanvir?.name, title: "COO", signatureFileId: fileId });
    await db().update(schema.users).set({ name: tanvir?.name, roleId: tanvir?.roleId }).where(eq(schema.users.id, TANVIR));
  });

  it("rejects a Member, an unknown person and a deactivated Superadmin", async () => {
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: "usr_farhan", body: draftBody });
    const url = `/api/v1/documents/${draft.id}/issue`;
    for (const signatoryUserId of ["usr_misbah", "usr_farhan", "usr_nobody"]) {
      const res = await call("POST", url, { as: "usr_farhan", body: { fields: salaryFields, signatoryUserId } });
      expect(res.status).toBe(400);
      expect(JSON.stringify(await res.json())).toContain("Choose an active Superadmin as the signer.");
    }
    await db().update(schema.users).set({ status: "deactivated" }).where(eq(schema.users.id, MONIR));
    expect((await call("POST", url, { as: "usr_farhan", body: { fields: salaryFields, signatoryUserId: MONIR } })).status).toBe(400);
    await db().update(schema.users).set({ status: "active" }).where(eq(schema.users.id, MONIR));
    // Still a draft after the refusals.
    expect((await json<DocumentRecord>("GET", `/api/v1/documents/${draft.id}`, { as: "usr_farhan" })).status).toBe("draft");
  });

  it("keeps the entity's default signatory when no signer is given", async () => {
    const issued = await issue();
    expect(issued.signatory?.userId).toBeUndefined();
    expect(issued.signatory?.name).toBeTruthy();
    const row = await db().select().from(schema.documents).where(eq(schema.documents.id, issued.id)).get();
    expect(row?.signatoryUserId).toBeNull();
    expect(row?.signatoryId).toBeTruthy();
  });
});
