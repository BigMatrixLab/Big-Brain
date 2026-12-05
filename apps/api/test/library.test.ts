import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { LibraryAccess, LibraryCategory, LibraryDocument, LibraryPage } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/lib/ids";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Document Hub library: Misbah is in prj_scriptor, Nadia is not, Farhan is an Admin, Tanvir a Superadmin.
const MEMBER = "usr_misbah";
const OUTSIDER = "usr_nadia";
const ADMIN = "usr_farhan";
const SUPER = "usr_tanvir";
const DAY = 86_400_000;
const inDays = (n: number) => dhakaDayKey(Date.now() + n * DAY);

/** A file row as it is after a finished upload. */
async function makeFile(uploadedBy = ADMIN, over: Partial<typeof schema.files.$inferInsert> = {}): Promise<string> {
  const id = newId("fil");
  await db().insert(schema.files).values({
    id, r2Key: `library/${id}`, filename: "agreement.pdf", contentType: "application/pdf", sizeBytes: 1234,
    ownerModule: "library", uploadedBy, createdAt: Date.now(), confirmedAt: Date.now(), ...over,
  });
  return id;
}

async function create(over: Record<string, unknown> = {}, as = ADMIN): Promise<LibraryDocument> {
  const fileId = await makeFile(as);
  return json<LibraryDocument>("POST", "/api/v1/library", {
    as, status: 201,
    body: { title: "Test agreement", categoryId: "lcat_contract", entityScope: "solutions", fileId, ...over },
  });
}

async function errorOf(res: Response): Promise<{ code: string; details: Record<string, string> }> {
  return ((await res.json()) as { error: { code: string; details: Record<string, string> } }).error;
}

describe("library", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(projectsSeed);
    await seedModule(documentsSeed);
  });

  describe("access", () => {
    it("lets Admins and Superadmins manage, a Member in a project view, an outsider nothing", async () => {
      expect(await json<LibraryAccess>("GET", "/api/v1/library/access", { as: ADMIN })).toEqual({ canView: true, canManage: true });
      expect(await json<LibraryAccess>("GET", "/api/v1/library/access", { as: SUPER })).toEqual({ canView: true, canManage: true });
      expect(await json<LibraryAccess>("GET", "/api/v1/library/access", { as: MEMBER })).toEqual({ canView: true, canManage: false });
      expect(await json<LibraryAccess>("GET", "/api/v1/library/access", { as: OUTSIDER })).toEqual({ canView: false, canManage: false });
      expect((await call("GET", "/api/v1/library/access")).status).toBe(401);
    });
  });

  describe("categories", () => {
    it("lists the eight seeded categories to everyone signed in", async () => {
      for (const as of [MEMBER, OUTSIDER, ADMIN, SUPER]) {
        const list = await json<LibraryCategory[]>("GET", "/api/v1/library/categories", { as });
        expect(list.slice(0, 8).map((c) => c.id)).toEqual(["lcat_mou", "lcat_nda", "lcat_contract", "lcat_funding_application", "lcat_funding_document", "lcat_disbursement_form", "lcat_invoice", "lcat_other"]);
      }
      expect((await call("GET", "/api/v1/library/categories")).status).toBe(401);
    });

    it("lets Admins add, rename, move and retire; refuses Members", async () => {
      for (const as of [MEMBER, OUTSIDER]) {
        expect((await call("POST", "/api/v1/library/categories", { as, body: { name: "Policy" } })).status).toBe(403);
        expect((await call("PATCH", "/api/v1/library/categories/lcat_other", { as, body: { name: "Misc" } })).status).toBe(403);
      }
      const added = await json<LibraryCategory>("POST", "/api/v1/library/categories", { as: ADMIN, status: 201, body: { name: "Policy" } });
      expect(added.position).toBe(8);
      const renamed = await json<LibraryCategory>("PATCH", `/api/v1/library/categories/${added.id}`, { as: SUPER, body: { name: "Policies", position: 3 } });
      expect(renamed).toMatchObject({ name: "Policies", position: 3, retired: false });
      expect((await json<LibraryCategory>("PATCH", `/api/v1/library/categories/${added.id}`, { as: ADMIN, body: { retired: true } })).retired).toBe(true);
      expect((await json<LibraryCategory>("PATCH", `/api/v1/library/categories/${added.id}`, { as: ADMIN, body: { retired: false } })).retired).toBe(false);
      expect((await call("PATCH", "/api/v1/library/categories/lcat_missing", { as: ADMIN, body: { name: "X" } })).status).toBe(404);
    });

    it("rejects a duplicate name, ignoring case, with a field message", async () => {
      const res = await call("POST", "/api/v1/library/categories", { as: ADMIN, body: { name: "nda" } });
      expect(res.status).toBe(400);
      expect((await errorOf(res)).details.name).toMatch(/no other category/);
      const rename = await call("PATCH", "/api/v1/library/categories/lcat_other", { as: ADMIN, body: { name: "MOU" } });
      expect(rename.status).toBe(400);
      // Keeping your own name is fine.
      expect((await call("PATCH", "/api/v1/library/categories/lcat_other", { as: ADMIN, body: { name: "OTHER" } })).status).toBe(200);
      await json("PATCH", "/api/v1/library/categories/lcat_other", { as: ADMIN, body: { name: "Other" } });
    });
  });

  describe("list", () => {
    it("shows a Member only non-confidential, active documents of their projects", async () => {
      const page = await json<LibraryPage>("GET", "/api/v1/library", { as: MEMBER });
      expect(page.items.length).toBeGreaterThan(0);
      expect(page.items.every((d) => d.project?.id === "prj_scriptor" && !d.confidential && d.archivedAt === null)).toBe(true);
      const outsider = await json<LibraryPage>("GET", "/api/v1/library", { as: OUTSIDER });
      expect(outsider.items).toEqual([]);
      expect(outsider.nextCursor).toBeNull();
      // Members cannot ask for archived or other projects' documents.
      expect((await json<LibraryPage>("GET", "/api/v1/library?archived=true", { as: MEMBER })).items).toEqual([]);
      expect((await json<LibraryPage>("GET", "/api/v1/library?project=prj_ledger", { as: MEMBER })).items).toEqual([]);
      expect((await call("GET", "/api/v1/library")).status).toBe(401);
    });

    it("shows Admins and Superadmins everything, with the confidential one", async () => {
      for (const as of [ADMIN, SUPER]) {
        const page = await json<LibraryPage>("GET", "/api/v1/library", { as });
        expect(page.items.length).toBeGreaterThanOrEqual(8);
        expect(page.items.some((d) => d.confidential)).toBe(true);
        const first = page.items[0]!;
        expect(first.category.name).toBeTruthy();
        expect(first.current?.fileName).toBeTruthy();
      }
    });

    it("works out expiry on the Dhaka day", async () => {
      const soon = await create({ title: "Expiry soon", expiresOn: inDays(5) });
      const today = await create({ title: "Expiry today", expiresOn: inDays(0) });
      const expired = await create({ title: "Expiry gone", expiresOn: inDays(-2) });
      const ok = await create({ title: "Expiry far", expiresOn: inDays(31) });
      const edge = await create({ title: "Expiry edge", expiresOn: inDays(30) });
      const none = await create({ title: "Expiry none" });
      expect(soon).toMatchObject({ daysToExpiry: 5, expiryStatus: "soon" });
      expect(today).toMatchObject({ daysToExpiry: 0, expiryStatus: "soon" });
      expect(expired).toMatchObject({ daysToExpiry: -2, expiryStatus: "expired" });
      expect(ok).toMatchObject({ daysToExpiry: 31, expiryStatus: "ok" });
      expect(edge.expiryStatus).toBe("soon");
      expect(none).toMatchObject({ daysToExpiry: null, expiryStatus: "none" });
      const page = await json<LibraryPage>("GET", "/api/v1/library?expiring=30&q=Expiry", { as: ADMIN });
      expect(page.items.map((d) => d.title).sort()).toEqual(["Expiry edge", "Expiry soon", "Expiry today"]);
    });

    it("filters by entity (both means null only), category, project, tag and q", async () => {
      await create({ title: "Filter lab", entityScope: "lab", categoryId: "lcat_nda", tags: ["Zebra"], counterparty: "Quokka Ltd", notes: "mentions walrus" });
      await create({ title: "Filter both", entityScope: null, categoryId: "lcat_nda", projectId: "prj_ledger" });
      const get = (qs: string) => json<LibraryPage>("GET", `/api/v1/library?${qs}`, { as: ADMIN }).then((p) => p.items.map((d) => d.title));
      expect(await get("q=Filter&entity=both")).toEqual(["Filter both"]);
      expect((await get("q=Filter&entity=lab")).sort()).toEqual(["Filter both", "Filter lab"]);
      expect(await get("q=Filter&entity=solutions")).toEqual(["Filter both"]);
      expect((await get("category=lcat_nda&q=Filter")).sort()).toEqual(["Filter both", "Filter lab"]);
      expect(await get("project=prj_ledger&q=Filter")).toEqual(["Filter both"]);
      expect(await get("tag=zebra")).toEqual(["Filter lab"]);
      expect(await get("q=quokka")).toEqual(["Filter lab"]);
      expect(await get("q=WALRUS")).toEqual(["Filter lab"]);
      expect(await get("q=100%25")).toEqual([]);
      expect((await call("GET", "/api/v1/library?expiring=7", { as: ADMIN })).status).toBe(400);
    });

    it("pages 50 at a time with a keyset cursor", async () => {
      const fileBase = Date.now();
      const rows = Array.from({ length: 55 }, (_, i) => ({
        id: `ldoc_page_${String(i).padStart(2, "0")}`, title: `Paged ${i}`, categoryId: "lcat_other", entityScope: null, tags: [], confidential: false,
        createdBy: ADMIN, createdAt: fileBase, updatedBy: ADMIN, updatedAt: fileBase + 10_000_000 + Math.floor(i / 2),
      }));
      for (let i = 0; i < rows.length; i += 8) await db().insert(schema.libraryDocuments).values(rows.slice(i, i + 8));
      const first = await json<LibraryPage>("GET", "/api/v1/library?q=Paged", { as: ADMIN });
      expect(first.items).toHaveLength(50);
      expect(first.nextCursor).toBeTruthy();
      const second = await json<LibraryPage>("GET", `/api/v1/library?q=Paged&cursor=${first.nextCursor}`, { as: ADMIN });
      expect(second.items).toHaveLength(5);
      expect(second.nextCursor).toBeNull();
      const ids = [...first.items, ...second.items].map((d) => d.id);
      expect(new Set(ids).size).toBe(55);
      expect(ids[0]).toBe("ldoc_page_54");
      expect((await call("GET", "/api/v1/library?cursor=nonsense", { as: ADMIN })).status).toBe(400);
    });
  });

  describe("detail", () => {
    it("shows a Member a visible document and hides the rest with 404", async () => {
      const visible = await json<LibraryDocument>("GET", "/api/v1/library/ldoc_2", { as: MEMBER });
      expect(visible.versions).toHaveLength(1);
      expect(visible.history[0]?.action).toBe("created");
      expect(visible.createdBy.id).toBe("usr_tanvir");
      expect((await call("GET", "/api/v1/library/ldoc_2", { as: OUTSIDER })).status).toBe(404);
      expect((await call("GET", "/api/v1/library/ldoc_5", { as: MEMBER })).status).toBe(404);
      expect((await call("GET", "/api/v1/library/ldoc_1", { as: MEMBER })).status).toBe(404);
      expect((await call("GET", "/api/v1/library/ldoc_nope", { as: ADMIN })).status).toBe(404);
      expect((await call("GET", "/api/v1/library/ldoc_2")).status).toBe(401);
      for (const as of [ADMIN, SUPER]) expect((await json<LibraryDocument>("GET", "/api/v1/library/ldoc_5", { as })).confidential).toBe(true);
    });
  });

  describe("create", () => {
    it("is for Admins and Superadmins only", async () => {
      const body = { title: "Nope", categoryId: "lcat_nda", entityScope: "lab", fileId: "fil_x" };
      for (const as of [MEMBER, OUTSIDER]) expect((await call("POST", "/api/v1/library", { as, body })).status).toBe(403);
      expect((await call("POST", "/api/v1/library", { body })).status).toBe(401);
    });

    it("writes the document, version 1, history and current file in one go", async () => {
      const doc = await create({ title: "Fresh MoU", categoryId: "lcat_mou", entityScope: "lab", projectId: "prj_scriptor", counterparty: "Acme", tags: ["a", "b"], versionNote: "First" }, SUPER);
      expect(doc).toMatchObject({ title: "Fresh MoU", versionCount: 1, project: { id: "prj_scriptor" }, tags: ["a", "b"] });
      expect(doc.versions[0]).toMatchObject({ version: 1, note: "First", fileName: "agreement.pdf", size: 1234 });
      expect(doc.history.map((h) => h.action)).toEqual(["created"]);
      const row = await db().select().from(schema.libraryDocuments).where(eq(schema.libraryDocuments.id, doc.id)).get();
      expect(row?.currentFileId).toBe(doc.versions[0]?.fileId);
    });

    it("checks the file: module, confirmed, owner, already linked, missing", async () => {
      const body = { title: "File checks", categoryId: "lcat_nda", entityScope: "lab" };
      const post = (fileId: string) => call("POST", "/api/v1/library", { as: ADMIN, body: { ...body, fileId } });
      const cases: [string, string][] = [
        [await makeFile(ADMIN, { ownerModule: "card" }), "library document"],
        [await makeFile(ADMIN, { confirmedAt: null }), "did not finish"],
        [await makeFile("usr_rafi"), "find your upload"],
        ["fil_missing", "find your upload"],
      ];
      for (const [fileId, text] of cases) {
        const res = await post(fileId);
        expect(res.status, fileId).toBe(400);
        expect((await errorOf(res)).details.fileId).toContain(text);
      }
      const used = await create();
      const again = await post(used.versions[0]!.fileId);
      expect(again.status).toBe(400);
      expect((await errorOf(again)).details.fileId).toMatch(/already stored/);
    });

    it("rejects a retired or unknown category, and an unknown project or opportunity", async () => {
      const retired = await json<LibraryCategory>("POST", "/api/v1/library/categories", { as: ADMIN, status: 201, body: { name: "Old kind" } });
      await json("PATCH", `/api/v1/library/categories/${retired.id}`, { as: ADMIN, body: { retired: true } });
      const attempt = async (over: Record<string, unknown>) => call("POST", "/api/v1/library", { as: ADMIN, body: { title: "Bad link", entityScope: null, categoryId: "lcat_nda", fileId: await makeFile(), ...over } });
      expect((await errorOf(await attempt({ categoryId: retired.id }))).details.categoryId).toMatch(/not retired/);
      expect((await errorOf(await attempt({ categoryId: "lcat_nope" }))).details.categoryId).toBeTruthy();
      expect((await errorOf(await attempt({ projectId: "prj_nope" }))).details.projectId).toBeTruthy();
      expect((await errorOf(await attempt({ opportunityId: "fopp_nope" }))).details.opportunityId).toBeTruthy();
      expect((await call("POST", "/api/v1/library", { as: ADMIN, body: { title: "", categoryId: "lcat_nda", entityScope: null, fileId: "x" } })).status).toBe(400);
    });
  });

  describe("edit", () => {
    it("is for Admins and Superadmins only", async () => {
      for (const as of [MEMBER, OUTSIDER]) expect((await call("PATCH", "/api/v1/library/ldoc_2", { as, body: { title: "Hacked" } })).status).toBe(403);
    });

    it("records only the changed fields in history", async () => {
      const doc = await create({ title: "Before", counterparty: "Same" });
      const edited = await json<LibraryDocument>("PATCH", `/api/v1/library/${doc.id}`, { as: SUPER, body: { title: "After", counterparty: "Same", confidential: true } });
      expect(edited).toMatchObject({ title: "After", confidential: true });
      const entry = edited.history[0]!;
      expect(entry.action).toBe("edited");
      expect(entry.oldValue).toEqual({ title: "Before", confidential: false });
      expect(entry.newValue).toEqual({ title: "After", confidential: true });
      // Nothing changed: no new history row.
      const same = await json<LibraryDocument>("PATCH", `/api/v1/library/${doc.id}`, { as: ADMIN, body: { title: "After" } });
      expect(same.history).toHaveLength(2);
      expect((await call("PATCH", "/api/v1/library/ldoc_nope", { as: ADMIN, body: { title: "x" } })).status).toBe(404);
    });

    it("checks dates against stored values and links", async () => {
      const doc = await create({ signedOn: "2026-05-01" });
      const bad = await call("PATCH", `/api/v1/library/${doc.id}`, { as: ADMIN, body: { expiresOn: "2026-04-01" } });
      expect(bad.status).toBe(400);
      expect((await errorOf(bad)).details.expiresOn).toMatch(/on or after/);
      expect((await call("PATCH", `/api/v1/library/${doc.id}`, { as: ADMIN, body: { projectId: "prj_nope" } })).status).toBe(400);
    });
  });

  describe("versions", () => {
    it("is for Admins and Superadmins only", async () => {
      for (const as of [MEMBER, OUTSIDER]) expect((await call("POST", "/api/v1/library/ldoc_2/versions", { as, body: { fileId: "x" } })).status).toBe(403);
    });

    it("adds version 2 as the current file, newest first", async () => {
      const doc = await create();
      const fileId = await makeFile(SUPER, { filename: "agreement-v2.pdf" });
      const updated = await json<LibraryDocument>("POST", `/api/v1/library/${doc.id}/versions`, { as: SUPER, status: 201, body: { fileId, note: "Signed copy" } });
      expect(updated.versions.map((v) => v.version)).toEqual([2, 1]);
      expect(updated.current).toMatchObject({ version: 2, fileName: "agreement-v2.pdf", note: "Signed copy" });
      expect(updated.history[0]).toMatchObject({ action: "version_added", newValue: { version: 2 } });
      const row = await db().select().from(schema.libraryDocuments).where(eq(schema.libraryDocuments.id, doc.id)).get();
      expect(row?.currentFileId).toBe(fileId);
    });

    it("applies the same file checks", async () => {
      const doc = await create();
      const wrong = await call("POST", `/api/v1/library/${doc.id}/versions`, { as: ADMIN, body: { fileId: await makeFile(ADMIN, { ownerModule: "chat" }) } });
      expect((await errorOf(wrong)).details.fileId).toBeTruthy();
      const unconfirmed = await call("POST", `/api/v1/library/${doc.id}/versions`, { as: ADMIN, body: { fileId: await makeFile(ADMIN, { confirmedAt: null }) } });
      expect(unconfirmed.status).toBe(400);
      const others = await call("POST", `/api/v1/library/${doc.id}/versions`, { as: ADMIN, body: { fileId: await makeFile("usr_rafi") } });
      expect(others.status).toBe(400);
      const linked = await call("POST", `/api/v1/library/${doc.id}/versions`, { as: ADMIN, body: { fileId: doc.versions[0]!.fileId } });
      expect(linked.status).toBe(400);
      expect((await call("POST", "/api/v1/library/ldoc_nope/versions", { as: ADMIN, body: { fileId: await makeFile() } })).status).toBe(404);
    });
  });

  describe("archive and restore", () => {
    it("is for Admins and Superadmins only", async () => {
      for (const as of [MEMBER, OUTSIDER]) {
        expect((await call("POST", "/api/v1/library/ldoc_2/archive", { as })).status).toBe(403);
        expect((await call("POST", "/api/v1/library/ldoc_2/restore", { as })).status).toBe(403);
      }
    });

    it("writes history and an audit row, and hides the document from Members", async () => {
      const doc = await create({ projectId: "prj_scriptor", title: "To archive" });
      expect((await call("GET", `/api/v1/library/${doc.id}`, { as: MEMBER })).status).toBe(200);
      const archived = await json<LibraryDocument>("POST", `/api/v1/library/${doc.id}/archive`, { as: SUPER });
      expect(archived.archivedAt).toBeTruthy();
      expect(archived.archivedBy?.id).toBe(SUPER);
      expect(archived.history[0]?.action).toBe("archived");
      expect((await call("GET", `/api/v1/library/${doc.id}`, { as: MEMBER })).status).toBe(404);
      expect((await json<LibraryPage>("GET", "/api/v1/library?archived=true&q=To%20archive", { as: ADMIN })).items).toHaveLength(1);
      expect((await json<LibraryPage>("GET", "/api/v1/library?q=To%20archive", { as: ADMIN })).items).toHaveLength(0);
      expect((await call("POST", `/api/v1/library/${doc.id}/archive`, { as: ADMIN })).status).toBe(409);
      const restored = await json<LibraryDocument>("POST", `/api/v1/library/${doc.id}/restore`, { as: ADMIN });
      expect(restored.archivedAt).toBeNull();
      expect(restored.history.slice(0, 2).map((h) => h.action)).toEqual(["restored", "archived"]);
      expect((await call("POST", `/api/v1/library/${doc.id}/restore`, { as: ADMIN })).status).toBe(409);
      const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, doc.id)).all();
      expect(audit.map((a) => a.action).sort()).toEqual(["library.archived", "library.restored"]);
      expect(audit.find((a) => a.action === "library.archived")?.actorId).toBe(SUPER);
      // The document row is never removed.
      expect(await db().select().from(schema.libraryDocuments).where(eq(schema.libraryDocuments.id, doc.id)).get()).toBeTruthy();
    });
  });

  describe("file links", () => {
    it("serves a visible version to a Member and audits nothing for a plain document", async () => {
      const doc = await json<LibraryDocument>("GET", "/api/v1/library/ldoc_2", { as: MEMBER });
      const url = await json<{ url: string; expiresAt: string }>("GET", `/api/v1/library/ldoc_2/versions/${doc.versions[0]!.id}/url`, { as: MEMBER });
      expect(url.url).toContain("/api/v1/files/");
      expect(Date.parse(url.expiresAt)).toBeGreaterThan(Date.now());
      const audit = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.targetId, "ldoc_2"), eq(schema.auditLog.action, "library.file_viewed" as never))).all();
      expect(audit).toHaveLength(0);
    });

    it("hides versions from an outsider and of other documents", async () => {
      const doc = await json<LibraryDocument>("GET", "/api/v1/library/ldoc_2", { as: ADMIN });
      const versionId = doc.versions[0]!.id;
      expect((await call("GET", `/api/v1/library/ldoc_2/versions/${versionId}/url`, { as: OUTSIDER })).status).toBe(404);
      expect((await call("GET", `/api/v1/library/ldoc_3/versions/${versionId}/url`, { as: ADMIN })).status).toBe(404);
      expect((await call("GET", `/api/v1/library/ldoc_2/versions/${versionId}/url`)).status).toBe(401);
    });

    it("audits every view of a confidential document's file, and hides it from Members", async () => {
      const doc = await create({ title: "Secret terms", confidential: true, projectId: "prj_scriptor" });
      const versionId = doc.versions[0]!.id;
      expect((await call("GET", `/api/v1/library/${doc.id}/versions/${versionId}/url`, { as: MEMBER })).status).toBe(404);
      expect((await call("GET", `/api/v1/library/${doc.id}/versions/${versionId}/url`, { as: OUTSIDER })).status).toBe(404);
      for (const as of [ADMIN, SUPER]) await json("GET", `/api/v1/library/${doc.id}/versions/${versionId}/url`, { as });
      const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, doc.id)).all();
      const views = audit.filter((a) => a.action === "library.file_viewed");
      expect(views.map((a) => a.actorId).sort()).toEqual([ADMIN, SUPER].sort());
    });

    it("applies the library read rule through GET /v1/files/:id/url", async () => {
      const open = await create({ title: "Open file", projectId: "prj_scriptor" });
      const secret = await create({ title: "Hidden file", projectId: "prj_scriptor", confidential: true });
      const loose = await create({ title: "No project file" });
      const fileOf = (d: LibraryDocument) => d.versions[0]!.fileId;
      expect((await call("GET", `/api/v1/files/${fileOf(open)}/url`, { as: MEMBER })).status).toBe(200);
      expect((await call("GET", `/api/v1/files/${fileOf(open)}/url`, { as: OUTSIDER })).status).toBe(404);
      expect((await call("GET", `/api/v1/files/${fileOf(secret)}/url`, { as: MEMBER })).status).toBe(404);
      expect((await call("GET", `/api/v1/files/${fileOf(loose)}/url`, { as: MEMBER })).status).toBe(404);
      // Confidential files go through the audited library route only, so even a Superadmin gets 404 here.
      expect((await call("GET", `/api/v1/files/${fileOf(secret)}/url`, { as: SUPER })).status).toBe(404);
      expect((await call("GET", `/api/v1/files/${fileOf(open)}/url`, { as: SUPER })).status).toBe(200);
      // Archived: gone for the Member.
      await json("POST", `/api/v1/library/${open.id}/archive`, { as: ADMIN });
      expect((await call("GET", `/api/v1/files/${fileOf(open)}/url`, { as: MEMBER })).status).toBe(404);
    });

    it("accepts the library module for uploads, up to 25 MB", async () => {
      const ok = await json<{ fileId: string }>("POST", "/api/v1/files/upload-url", { as: ADMIN, body: { fileName: "big.pdf", contentType: "application/pdf", size: 20 * 1024 * 1024, ownerModule: "library" } });
      expect(ok.fileId).toBeTruthy();
      expect((await call("POST", "/api/v1/files/upload-url", { as: ADMIN, body: { fileName: "huge.pdf", contentType: "application/pdf", size: 26 * 1024 * 1024, ownerModule: "library" } })).status).toBe(400);
    });
  });
});
