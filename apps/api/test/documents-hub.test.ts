import { schema } from "@big-brain/db";
import type { DocumentCategory, HubBulkResult, HubCounts, HubHistoryEntry, HubItem, HubItemsPage, LibraryItem, MyDocuments, StorageUsage, StoredFile } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { env } from "cloudflare:test";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const ADMIN = "usr_farhan";
const SUPER = "usr_tanvir";
const SECRET = "test-cron-secret";

const items = (query = "", as = ADMIN) => json<HubItemsPage>("GET", `/api/v1/hub/items${query}`, { as });

describe("organised document hub", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(projectsSeed);
    await seedModule(documentsSeed);
  });

  it("lists issued letters, people's files and organisation files, and hides confidential ones from Admins", async () => {
    const page = await items("?limit=100");
    const kinds = new Set(page.items.map((i) => i.kind));
    expect([...kinds].sort()).toEqual(["issued", "library", "upload"]);
    expect(page.items.some((i) => i.id === "lib_08")).toBe(false);
    const all = await items("?limit=100", SUPER);
    expect(all.items.find((i) => i.id === "lib_08")?.confidential).toBe(true);
    expect(all.total).toBe(page.total + 1);
    expect((await call("GET", "/api/v1/hub/items/library/lib_08", { as: ADMIN })).status).toBe(404);
    expect((await call("GET", "/api/v1/hub/items", { as: "usr_misbah" })).status).toBe(403);

    // Issued letters file themselves: payslips under Payroll, the rest under HR letters.
    expect(page.items.find((i) => i.id === "doc_s02")?.categoryId).toBe("cat_payroll");
    expect(page.items.find((i) => i.id === "doc_s04")?.categoryId).toBe("cat_hr_letters");
    expect(page.items.find((i) => i.id === "upl_01")?.categoryId).toBe("cat_personal");
  });

  it("filters by category, tag and search, pages, and counts the rail", async () => {
    const funding = await items("?categoryId=cat_funding");
    expect(funding.items.map((i) => i.id).sort()).toEqual(["lib_04", "lib_05", "lib_06"]);
    const grants = await items("?tag=grant");
    expect(grants.items.map((i) => i.id).sort()).toEqual(["lib_04", "lib_05"]);
    const acme = await items("?q=acme");
    expect(acme.items.map((i) => i.id)).toEqual(["lib_02"]);
    const first = await items("?limit=5");
    expect(first.items).toHaveLength(5);
    expect(first.nextCursor).toBe("5");
    const second = await items("?limit=5&cursor=5");
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);

    const counts = await json<HubCounts>("GET", "/api/v1/hub/counts", { as: ADMIN });
    expect(counts.confidential).toBe(0);
    expect(counts.categories.cat_funding).toBe(3);
    expect(counts.drafts).toBe(3);
    const superCounts = await json<HubCounts>("GET", "/api/v1/hub/counts", { as: SUPER });
    expect(superCounts.confidential).toBe(1);
  });

  it("lets only a Superadmin rename or move someone's own file, and tells the owner", async () => {
    expect((await call("PATCH", "/api/v1/hub/items/upload/upl_01", { as: ADMIN, body: { title: "CV 2026" } })).status).toBe(403);
    // Tags and notes are fine for an Admin.
    const tagged = await json<HubItem>("PATCH", "/api/v1/hub/items/upload/upl_01", { as: ADMIN, body: { tags: ["HR", "hr", " cv "] } });
    expect(tagged.tags).toEqual(["cv", "hr"]);

    const moved = await json<HubItem>("PATCH", "/api/v1/hub/items/upload/upl_01", { as: SUPER, body: { title: "CV, Misbah Khan", categoryId: "cat_other" } });
    expect(moved.title).toBe("CV, Misbah Khan");
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_misbah" });
    const cv = mine.uploads.find((u) => u.id === "upl_01");
    expect(cv?.changes?.map((c) => [c.field, c.from, c.to, c.by.id])).toEqual([
      ["title", "CV", "CV, Misbah Khan", SUPER],
      ["category", "Personal files", "Other", SUPER],
    ]);
    expect((await call("POST", "/api/v1/me/documents/uploads/upl_01/changes/dismiss", { as: "usr_misbah" })).status).toBe(204);
    const after = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_misbah" });
    expect(after.uploads.find((u) => u.id === "upl_01")?.changes).toBeUndefined();
  });

  it("keeps issued letters locked apart from their filing details", async () => {
    expect((await call("PATCH", "/api/v1/hub/items/issued/doc_s04", { as: ADMIN, body: { title: "Renamed" } })).status).toBe(400);
    const filed = await json<HubItem>("PATCH", "/api/v1/hub/items/issued/doc_s04", { as: ADMIN, body: { notes: "For the City Bank loan", tags: ["bank"] } });
    expect(filed.notes).toBe("For the City Bank loan");
    expect(filed.tags).toEqual(["bank"]);
  });

  it("adds an organisation file with versions; only a Superadmin marks it confidential", async () => {
    const body = { title: "MoU with BUET", categoryId: "cat_mous", entity: "lab", counterparty: "BUET", tags: ["research"] };
    expect((await call("POST", "/api/v1/library", { as: ADMIN, body: { ...body, confidential: true } })).status).toBe(403);
    const created = await json<LibraryItem>("POST", "/api/v1/library", { as: ADMIN, body });
    expect(created.files).toEqual([]);
    const v1 = await json<LibraryItem & { uploadUrl: string }>("POST", `/api/v1/library/${created.id}/files`, {
      as: ADMIN,
      body: { fileName: "mou-buet.pdf", size: 1000, mimeType: "application/pdf" },
    });
    expect(v1.uploadUrl).toContain("/blob?");
    const v2 = await json<LibraryItem>("POST", `/api/v1/library/${created.id}/files`, { as: ADMIN, body: { fileName: "mou-buet-signed.pdf", size: 1200, mimeType: "application/pdf" } });
    expect(v2.files.map((f) => f.version)).toEqual([2, 1]);
    expect(v2.file?.fileName).toBe("mou-buet-signed.pdf");
  });

  it("moves, tags and archives in bulk, skipping what the viewer may not change", async () => {
    const result = await json<HubBulkResult>("POST", "/api/v1/hub/bulk", {
      as: ADMIN,
      body: { items: [{ kind: "library", id: "lib_09" }, { kind: "upload", id: "upl_04" }, { kind: "issued", id: "doc_s05" }], categoryId: "cat_other" },
    });
    // Ayesha's own file needs a Superadmin to move it.
    expect(result).toEqual({ updated: 2, skipped: 1 });
    const archived = await json<HubBulkResult>("POST", "/api/v1/hub/bulk", { as: ADMIN, body: { items: [{ kind: "library", id: "lib_09" }], archived: true } });
    expect(archived.updated).toBe(1);
    const view = await items("?view=archived");
    expect(view.items.map((i) => i.id)).toContain("lib_09");
    expect((await items("?limit=100")).items.some((i) => i.id === "lib_09")).toBe(false);
  });

  it("adds sub-categories one level deep and retires categories", async () => {
    const sub = await json<DocumentCategory>("POST", "/api/v1/document-categories", { as: ADMIN, body: { name: "Leases", parentId: "cat_contracts" } });
    expect(sub.parentId).toBe("cat_contracts");
    expect((await call("POST", "/api/v1/document-categories", { as: ADMIN, body: { name: "Deeper", parentId: sub.id } })).status).toBe(400);
    await json("PATCH", "/api/v1/hub/items/library/lib_07", { as: ADMIN, body: { categoryId: sub.id } });
    // Choosing the parent also lists its sub-categories.
    expect((await items("?categoryId=cat_contracts")).items.map((i) => i.id)).toContain("lib_07");
    await json("PATCH", `/api/v1/document-categories/${sub.id}`, { as: ADMIN, body: { retired: true } });
    expect((await call("PATCH", "/api/v1/hub/items/library/lib_02", { as: ADMIN, body: { categoryId: sub.id } })).status).toBe(400);
  });

  it("reminds Superadmins 30 and 7 days before something expires, once each", async () => {
    const inFive = dhakaDayKey(Date.now() + 5 * 86_400_000);
    await json("PATCH", "/api/v1/hub/items/library/lib_03", { as: SUPER, body: { expiresOn: inFive } });
    const run = () => call("POST", "/api/internal/jobs/document-expiry?force=1", { headers: { "x-cron-secret": SECRET } });
    (env as { CRON_SECRET?: string }).CRON_SECRET = SECRET;
    expect((await run()).status).toBe(200);
    const notes = await db()
      .select()
      .from(schema.notifications)
      .where(and(eq(schema.notifications.kind, "document_expiring"), eq(schema.notifications.userId, SUPER)))
      .all();
    expect(notes.some((n) => n.payload.title.startsWith("Ledger Mobile service agreement expires in 5 days"))).toBe(true);
    expect(notes.every((n) => n.userId === SUPER)).toBe(true);
    const admins = await db().select().from(schema.notifications).where(and(eq(schema.notifications.kind, "document_expiring"), eq(schema.notifications.userId, ADMIN))).all();
    expect(admins).toHaveLength(0);
    const before = notes.length;
    await run();
    const again = await db()
      .select()
      .from(schema.notifications)
      .where(and(eq(schema.notifications.kind, "document_expiring"), eq(schema.notifications.userId, SUPER)))
      .all();
    expect(again.length).toBe(before);
  });

  it("keeps a readable history of each item", async () => {
    await json("PATCH", "/api/v1/hub/items/library/lib_01", { as: ADMIN, body: { categoryId: "cat_other", tags: ["research", "mou"] } });
    const history = await json<HubHistoryEntry[]>("GET", "/api/v1/hub/items/library/lib_01/history", { as: ADMIN });
    expect(history[0]?.text).toBe("Moved it to Other; Set the tags to research, mou");
    expect(history[0]?.actor?.id).toBe(ADMIN);
    const letter = await json<HubHistoryEntry[]>("GET", "/api/v1/hub/items/issued/doc_s09/history", { as: ADMIN });
    expect(letter.map((h) => h.text)).toEqual(expect.arrayContaining(["Issued it as BMS/HR/2026/0124", "Created the draft"]));
    expect(letter.some((h) => h.text.startsWith("Revoked it: Issued with the wrong joining date"))).toBe(true);
  });

  it("shows Members the organisation files of their projects, read only", async () => {
    // Misbah is on Ledger Mobile: its service agreement shows; archived and confidential files never do.
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: "usr_misbah" });
    expect(mine.projectFiles?.map((f) => f.id)).toEqual(["lib_03"]);
    const file = mine.projectFiles?.[0]?.file;
    expect((await call("GET", `/api/v1/library/files/${file?.id}/url`, { as: "usr_misbah" })).status).toBe(200);
    // Nadia is not on Ledger Mobile.
    expect((await call("GET", `/api/v1/library/files/${file?.id}/url`, { as: "usr_nadia" })).status).toBe(404);
    expect((await call("GET", "/api/v1/hub/items/library/lib_03", { as: "usr_misbah" })).status).toBe(403);
  });

  it("meters storage and lists every file with an export path, for Superadmins only", async () => {
    expect((await call("GET", "/api/v1/storage", { as: ADMIN })).status).toBe(403);
    const usage = await json<StorageUsage>("GET", "/api/v1/storage", { as: SUPER });
    expect(usage.limitBytes).toBe(10 * 1024 ** 3);
    expect(usage.modules.find((m) => m.module === "library_file")?.label).toBe("Organisation files");
    expect(usage.usedBytes).toBe(usage.modules.reduce((s, m) => s + m.bytes, 0));
    const files = await json<StoredFile[]>("GET", "/api/v1/storage/files", { as: SUPER });
    expect(files.find((f) => f.id === "fil_lib_04")?.path).toBe("Lab/Funding/ICT Division grant award letter.pdf");
    expect(files.find((f) => f.id === "fil_upl_04")?.path).toBe("People/Ayesha Rahman/CV.pdf");
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "storage.exported")).all();
    expect(audit.length).toBeGreaterThan(0);
    expect((await call("GET", "/api/v1/storage/files/fil_lib_04/url", { as: SUPER })).status).toBe(200);
  });
});