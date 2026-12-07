import { schema } from "@big-brain/db";
import type { AuditEntry, HubItem, LibraryDeleteResult, LibraryDeletionRequest, Notification, Page } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { call, db, json, seedModule, seedPeople, userRow } from "./helpers";

// Deleting an organisation file. An ordinary one goes at once; a confidential one needs a second Superadmin.
// Seed: two Superadmins (Tanvir and Dr Monir); lib_08 is confidential (the executive compensation agreement), lib_09 is an ordinary invoice.

const FIRST = "usr_tanvir";
const SECOND = "usr_monir";
const ADMIN = "usr_farhan";
const MEMBER = "usr_nadia";
const CONFIDENTIAL = "lib_08";
const ORDINARY = "lib_09";

const del = (id: string, as = FIRST) => call("DELETE", `/api/v1/library/${id}`, { as });
const requests = (as = FIRST) => json<LibraryDeletionRequest[]>("GET", "/api/v1/library/deletion-requests", { as });
const itemOf = (id: string, as = FIRST) => call("GET", `/api/v1/hub/items/library/${id}`, { as });

beforeAll(async () => {
  await seedPeople();
  await seedModule(documentsSeed);
});

describe("who may delete", () => {
  it("is for Superadmins only", async () => {
    expect((await del(ORDINARY, ADMIN)).status).toBe(403);
    expect((await del(ORDINARY, MEMBER)).status).toBe(403);
    expect((await call("DELETE", `/api/v1/library/${ORDINARY}`)).status).toBe(401);
    expect((await call("GET", "/api/v1/library/deletion-requests", { as: ADMIN })).status).toBe(403);
    expect((await del("lib_missing")).status).toBe(404);
  });
});

describe("an ordinary file", () => {
  it("is deleted at once, hidden everywhere and audited", async () => {
    const res = await json<LibraryDeleteResult>("DELETE", `/api/v1/library/${ORDINARY}`, { as: FIRST });
    expect(res).toEqual({ status: "deleted" });
    expect((await itemOf(ORDINARY)).status).toBe(404);
    const row = await db().select().from(schema.libraryItems).where(eq(schema.libraryItems.id, ORDINARY)).get();
    expect(row).toMatchObject({ deletedBy: FIRST });
    expect(row?.deletedAt).toBeGreaterThan(0);
    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=100", { as: FIRST });
    expect(log.items.some((e) => e.action === "document.deleted" && e.target.id === ORDINARY)).toBe(true);
    // Deleting it again finds nothing.
    expect((await del(ORDINARY)).status).toBe(404);
  });
});

describe("a confidential file", () => {
  let requestId = "";

  it("is not deleted by the Superadmin who asks: it becomes a request, and the other Superadmins are told", async () => {
    const res = await json<LibraryDeleteResult>("DELETE", `/api/v1/library/${CONFIDENTIAL}`, { as: FIRST });
    expect(res.status).toBe("requested");
    if (res.status !== "requested") return;
    requestId = res.request.id;
    expect(res.request).toMatchObject({ itemId: CONFIDENTIAL, itemTitle: "Executive compensation agreement", requestedBy: { id: FIRST } });

    // Still there, and marked as waiting.
    const item = await json<HubItem>("GET", `/api/v1/hub/items/library/${CONFIDENTIAL}`, { as: FIRST });
    expect(item.deletion).toMatchObject({ id: requestId, requestedBy: { id: FIRST } });
    expect((await db().select().from(schema.libraryItems).where(eq(schema.libraryItems.id, CONFIDENTIAL)).get())?.deletedAt).toBeNull();

    // The other Superadmin is notified in the app; the asker is not.
    const mine = await json<Page<Notification>>("GET", "/api/v1/me/notifications", { as: SECOND });
    const note = mine.items.find((n) => n.kind === "document_deletion_requested");
    expect(note).toMatchObject({ link: `/documents/?deletion=${requestId}`, actor: { id: FIRST } });
    expect(note?.title).toContain("Executive compensation agreement");
    const own = await json<Page<Notification>>("GET", "/api/v1/me/notifications", { as: FIRST });
    expect(own.items.some((n) => n.kind === "document_deletion_requested")).toBe(false);
    // And an email is queued for them.
    const secondEmail = (await userRow(SECOND))?.email;
    const mail = (await db().select().from(schema.outbox).all()).filter((o) => o.channel === "email" && o.recipient === secondEmail);
    expect(mail.some((o) => (o.payload as { subject: string }).subject.includes("Approval needed"))).toBe(true);
  });

  it("lists the waiting request for Superadmins, and an Admin cannot see the file at all", async () => {
    expect((await requests(SECOND)).map((r) => r.id)).toEqual([requestId]);
    expect((await itemOf(CONFIDENTIAL, ADMIN)).status).toBe(404);
  });

  it("cannot be asked for twice, and the asker cannot approve it", async () => {
    expect((await del(CONFIDENTIAL)).status).toBe(409);
    expect((await del(CONFIDENTIAL, SECOND)).status).toBe(409);
    const own = await call("POST", `/api/v1/library/deletion-requests/${requestId}/approve`, { as: FIRST });
    expect(own.status).toBe(403);
    expect(((await own.json()) as { error: { message: string } }).error.message).toMatch(/different Superadmin/i);
    expect((await call("POST", `/api/v1/library/deletion-requests/${requestId}/approve`, { as: ADMIN })).status).toBe(403);
    expect((await itemOf(CONFIDENTIAL)).status).toBe(200);
  });

  it("is kept when the second Superadmin declines, with the reason sent back", async () => {
    // The asker cannot decline their own; the other one can.
    expect((await call("POST", `/api/v1/library/deletion-requests/${requestId}/decline`, { as: FIRST, body: {} })).status).toBe(403);
    await json("POST", `/api/v1/library/deletion-requests/${requestId}/decline`, { as: SECOND, body: { note: "Still needed for the audit" } });
    expect((await itemOf(CONFIDENTIAL)).status).toBe(200);
    expect((await requests()).length).toBe(0);
    const notes = await json<Page<Notification>>("GET", "/api/v1/me/notifications", { as: FIRST });
    expect(notes.items.find((n) => n.kind === "document_deletion_decided")).toMatchObject({ body: "Still needed for the audit", actor: { id: SECOND } });
    // A decided request cannot be decided again.
    expect((await call("POST", `/api/v1/library/deletion-requests/${requestId}/approve`, { as: SECOND })).status).toBe(409);
  });

  it("can be withdrawn by the one who asked, and by nobody else", async () => {
    const res = await json<LibraryDeleteResult>("DELETE", `/api/v1/library/${CONFIDENTIAL}`, { as: FIRST });
    if (res.status !== "requested") throw new Error("expected a request");
    expect((await call("POST", `/api/v1/library/deletion-requests/${res.request.id}/withdraw`, { as: SECOND })).status).toBe(403);
    await json("POST", `/api/v1/library/deletion-requests/${res.request.id}/withdraw`, { as: FIRST });
    expect((await requests()).length).toBe(0);
    expect((await itemOf(CONFIDENTIAL)).status).toBe(200);
  });

  it("is deleted only when a different Superadmin approves", async () => {
    const res = await json<LibraryDeleteResult>("DELETE", `/api/v1/library/${CONFIDENTIAL}`, { as: FIRST });
    if (res.status !== "requested") throw new Error("expected a request");
    await json("POST", `/api/v1/library/deletion-requests/${res.request.id}/approve`, { as: SECOND });
    expect((await itemOf(CONFIDENTIAL)).status).toBe(404);
    expect((await itemOf(CONFIDENTIAL, SECOND)).status).toBe(404);
    const row = await db().select().from(schema.libraryItems).where(eq(schema.libraryItems.id, CONFIDENTIAL)).get();
    expect(row).toMatchObject({ deletedBy: FIRST });
    expect(await requests()).toEqual([]);
    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=100", { as: FIRST });
    const actions = log.items.filter((e) => e.target.id === CONFIDENTIAL).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["document.deletion_requested", "document.deletion_declined", "document.deletion_withdrawn", "document.deleted"]));
    const deleted = log.items.find((e) => e.action === "document.deleted" && e.target.id === CONFIDENTIAL);
    expect(deleted).toMatchObject({ actor: { id: SECOND } });
    expect(deleted?.details).toMatch(/asked and .* approved/);
  });
});

describe("with only one Superadmin", () => {
  it("cannot delete a confidential file at all, so one person never can", async () => {
    await db().update(schema.users).set({ permissionLevel: "member" }).where(eq(schema.users.id, SECOND));
    await db().update(schema.libraryItems).set({ deletedAt: null, deletedBy: null }).where(eq(schema.libraryItems.id, CONFIDENTIAL));
    const res = await del(CONFIDENTIAL);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/second Superadmin/i);
    expect((await itemOf(CONFIDENTIAL)).status).toBe(200);
    expect(await requests()).toEqual([]);
  });
});
