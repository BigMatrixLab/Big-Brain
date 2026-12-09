import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DocumentFields } from "@big-brain/types";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockDocuments } from "./documents";
import { resetPeopleMock } from "./people";

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });
const png = (size = 100, type = "image/png") => new File([new Uint8Array(size)], "sig.png", { type });
const MESSAGE = "Choose a PNG, JPG or WebP signature under 1 MB.";

const FIELDS: DocumentFields = { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Visa application" };
const issueInput = { typeId: "salary-certificate", entityId: "solutions", personId: "usr_misbah", fields: FIELDS } as const;

beforeEach(() => {
  resetPeopleMock();
  resetMockDocuments();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_monir" });
});
afterEach(() => resetMockSettings());

describe("my signature (mock)", () => {
  it("starts empty, then sets, replaces and deletes", async () => {
    await expect(api.people.mySignature()).resolves.toEqual({ fileId: null });
    const first = await api.people.setMySignature(png());
    expect(first.fileId).toBeTruthy();
    await expect(api.people.mySignature()).resolves.toEqual(first);
    const second = await api.people.setMySignature(png(200, "image/webp"));
    expect(second.fileId).not.toBe(first.fileId);
    await expect(api.people.mySignature()).resolves.toEqual(second);
    await expect(api.people.setMySignature(null)).resolves.toEqual({ fileId: null });
    await expect(api.people.mySignature()).resolves.toEqual({ fileId: null });
  });

  it("keeps one signature per Superadmin", async () => {
    await api.people.setMySignature(png());
    as("usr_tanvir");
    await expect(api.people.mySignature()).resolves.toEqual({ fileId: null });
  });

  it("gives Members and Admins a 403 on every call", async () => {
    for (const id of ["usr_misbah", "usr_farhan"]) {
      as(id);
      await expect(api.people.mySignature()).rejects.toMatchObject({ code: "forbidden", status: 403 });
      await expect(api.people.setMySignature(png())).rejects.toMatchObject({ code: "forbidden", status: 403 });
      await expect(api.people.setMySignature(null)).rejects.toMatchObject({ code: "forbidden", status: 403 });
    }
  });

  it("refuses a wrong type and a file over 1 MB with the server's message", async () => {
    await expect(api.people.setMySignature(png(100, "application/pdf"))).rejects.toMatchObject({ code: "invalid_input", message: MESSAGE });
    await expect(api.people.setMySignature(png(1024 * 1024 + 1))).rejects.toMatchObject({ code: "invalid_input", message: MESSAGE });
    await expect(api.people.mySignature()).resolves.toEqual({ fileId: null });
  });
});

describe("document signers and issuing with a signer (mock)", () => {
  it("lists the Superadmins with role name as title and their signature", async () => {
    const before = await api.documents.signers();
    expect(before.map((s) => s.userId).sort()).toEqual(["usr_monir", "usr_tanvir"]);
    expect(before.find((s) => s.userId === "usr_monir")).toMatchObject({ name: "Dr Monir Uddin", title: "CEO", signatureFileId: null });
    const { fileId } = await api.people.setMySignature(png());
    const after = await api.documents.signers();
    expect(after.find((s) => s.userId === "usr_monir")?.signatureFileId).toBe(fileId);
    expect(after.find((s) => s.userId === "usr_tanvir")?.signatureFileId).toBeNull();
  });

  it("refuses the list to Members", async () => {
    as("usr_misbah");
    await expect(api.documents.signers()).rejects.toMatchObject({ code: "forbidden" });
  });

  it("issues with the chosen signer as a snapshot, and keeps the default without one", async () => {
    const { fileId } = await api.people.setMySignature(png());
    as("usr_farhan");
    const signed = await api.documents.issue({ ...issueInput, signatoryUserId: "usr_monir" });
    expect(signed.signatory).toEqual({ userId: "usr_monir", name: "Dr Monir Uddin", title: "CEO", signatureFileId: fileId });
    const plain = await api.documents.issue(issueInput);
    expect(plain.signatory).toEqual({ name: "Tanvir Hasan", title: "Chief Operating Officer" });
  });

  it("refuses a signer who is not a Superadmin", async () => {
    as("usr_farhan");
    await expect(api.documents.issue({ ...issueInput, signatoryUserId: "usr_rafi" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.documents.issue({ ...issueInput, signatoryUserId: "usr_nobody" })).rejects.toMatchObject({ code: "invalid_input" });
  });
});
