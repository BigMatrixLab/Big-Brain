import { schema } from "@big-brain/db";
import type { FileManifestPage, FileUrls, StorageUsage } from "@big-brain/types";
import { desc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Storage meter and file export: Superadmins only. Misbah is a Member in a project, Nadia an outsider.
const MEMBER = "usr_misbah";
const OUTSIDER = "usr_nadia";
const ADMIN = "usr_farhan";
const SUPER = "usr_tanvir";
const BASE = Date.parse("2020-01-01T00:00:00Z");
let seq = 0;

type FileInsert = typeof schema.files.$inferInsert;
async function addFiles(rows: Array<Partial<FileInsert> & { id: string }>): Promise<void> {
  const full = rows.map((r) => ({
    r2Key: `${r.ownerModule ?? "card"}/${r.id}`, filename: "f.txt", contentType: "text/plain", sizeBytes: 1, ownerModule: "card", uploadedBy: ADMIN,
    createdAt: BASE + seq++, confirmedAt: BASE, ...r,
  }));
  // D1 allows 100 bound parameters per query: 11 columns, so 8 rows at a time.
  for (let i = 0; i < full.length; i += 8) await db().insert(schema.files).values(full.slice(i, i + 8));
}

async function addDoc(id: string, over: Partial<typeof schema.libraryDocuments.$inferInsert> = {}) {
  await db().insert(schema.libraryDocuments).values({
    id, title: "Deal", categoryId: "lcat_mou", entityScope: "lab", createdBy: ADMIN, createdAt: BASE, updatedBy: ADMIN, updatedAt: BASE, ...over,
  });
}
const link = (documentId: string, fileId: string, version = 1) =>
  db().insert(schema.libraryDocumentFiles).values({ id: `ldf_${fileId}`, documentId, fileId, version, uploadedBy: ADMIN, uploadedAt: BASE });

const manifest = (cursor?: string) => json<FileManifestPage>("GET", `/api/v1/admin/files/manifest${cursor ? `?cursor=${cursor}` : ""}`, { as: SUPER });
async function allRows() {
  const rows: FileManifestPage["rows"] = [];
  let cursor: string | undefined;
  do {
    const page = await manifest(cursor);
    rows.push(...page.rows);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return rows;
}

describe("storage", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(projectsSeed);
    await seedModule(documentsSeed);
  });

  describe("permissions", () => {
    const requests: Array<[string, string, unknown?]> = [
      ["GET", "/api/v1/admin/storage"],
      ["GET", "/api/v1/admin/files/manifest"],
      ["POST", "/api/v1/admin/files/urls", { fileIds: ["fil_x"] }],
      ["POST", "/api/v1/admin/files/events", { kind: "export_started", fileCount: 1 }],
    ];
    it("answers 403 to Members, outsiders and Admins, 401 to nobody, and lets a Superadmin in", async () => {
      for (const [method, path, body] of requests) {
        for (const as of [MEMBER, OUTSIDER, ADMIN]) {
          const res = await call(method, path, { as, body });
          expect(res.status, `${as} ${method} ${path}`).toBe(403);
          expect(((await res.json()) as { error: { code: string } }).error.code).toBe("forbidden");
        }
        expect((await call(method, path, { body })).status).toBe(401);
        expect((await call(method, path, { as: SUPER, body })).status, `${method} ${path}`).toBeLessThan(300);
      }
    });
  });

  describe("usage", () => {
    it("sums confirmed files by module, largest first, and ignores pending uploads", async () => {
      const before = await json<StorageUsage>("GET", "/api/v1/admin/storage", { as: SUPER });
      await addFiles([
        { id: "fil_u1", ownerModule: "zz_one", sizeBytes: 5_000_000 },
        { id: "fil_u2", ownerModule: "zz_one", sizeBytes: 1_000_000 },
        { id: "fil_u3", ownerModule: "zz_two", sizeBytes: 7_000_000 },
        { id: "fil_u4", ownerModule: "zz_two", sizeBytes: 900_000_000, confirmedAt: null },
      ]);
      const after = await json<StorageUsage>("GET", "/api/v1/admin/storage", { as: SUPER });
      expect(after.byModule.find((m) => m.module === "zz_one")).toEqual({ module: "zz_one", bytes: 6_000_000, files: 2 });
      expect(after.byModule.find((m) => m.module === "zz_two")).toEqual({ module: "zz_two", bytes: 7_000_000, files: 1 });
      expect(after.totalBytes - before.totalBytes).toBe(13_000_000);
      expect(after.totalBytes).toBe(after.byModule.reduce((n, m) => n + m.bytes, 0));
      expect(after.byModule.map((m) => m.bytes)).toEqual([...after.byModule.map((m) => m.bytes)].sort((a, b) => b - a));
      expect(after.limitBytes).toBe(10 * 1024 ** 3);
      expect(after.warnBytes).toBe(8 * 1024 ** 3);
    });
  });

  describe("manifest", () => {
    it("pages 500 at a time, oldest first, with a stable cursor and no pending files", async () => {
      const ids = Array.from({ length: 503 }, (_, i) => `fil_p${String(i).padStart(4, "0")}`);
      // Every row shares one timestamp for the first 10, so the id breaks the tie.
      await addFiles(ids.map((id, i) => ({ id, ownerModule: "zz_page", createdAt: BASE + 1_000_000 + (i < 10 ? 0 : i) })));
      await addFiles([{ id: "fil_p_pending", ownerModule: "zz_page", confirmedAt: null }]);
      const first = await manifest();
      expect(first.rows).toHaveLength(500);
      expect(first.nextCursor).toBeTruthy();
      const rows = await allRows();
      const mine = rows.filter((r) => r.module === "zz_page").map((r) => r.id);
      expect(mine).toEqual(ids);
      expect(rows.some((r) => r.id === "fil_p_pending")).toBe(false);
      const times = rows.map((r) => Date.parse(r.createdAt));
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
      expect((await call("GET", "/api/v1/admin/files/manifest?cursor=!!!", { as: SUPER })).status).toBe(400);
    });

    it("builds the library path with entity, category, version and project", async () => {
      await addDoc("ldoc_path0001", { title: "Grant MoU", categoryId: "lcat_mou", entityScope: "solutions", projectId: "prj_scriptor" });
      await addFiles([
        { id: "fil_l1", ownerModule: "library", filename: "Scan.PDF", sha256: "abc", createdAt: BASE + 5_000_000 },
        { id: "fil_l2", ownerModule: "library", filename: "scan2.pdf", createdAt: BASE + 5_000_001 },
      ]);
      await link("ldoc_path0001", "fil_l1", 1);
      await link("ldoc_path0001", "fil_l2", 2);
      const rows = await allRows();
      const v1 = rows.find((r) => r.id === "fil_l1")!;
      expect(v1.path).toBe("Library/Company/MoU/Grant MoU (v1).pdf");
      expect(v1).toMatchObject({ entity: "Company", module: "library", sha256: "abc", bucket: "r2-main", r2Key: "library/fil_l1", uploadedBy: ADMIN });
      expect(v1.project).toBeTruthy();
      expect(v1.createdAt).toBe(new Date(BASE + 5_000_000).toISOString());
      expect(rows.find((r) => r.id === "fil_l2")!.path).toBe("Library/Company/MoU/Grant MoU (v2).pdf");
    });

    it("uses Both for a document without an entity and null project and entity for other files", async () => {
      await addDoc("ldoc_both0001", { title: "Shared NDA", categoryId: "lcat_nda", entityScope: null });
      await addFiles([{ id: "fil_b1", ownerModule: "library", filename: "noext", createdAt: BASE + 5_100_000 }]);
      await link("ldoc_both0001", "fil_b1");
      const rows = await allRows();
      expect(rows.find((r) => r.id === "fil_b1")).toMatchObject({ entity: "Both", project: null, path: "Library/Both/NDA/Shared NDA (v1)" });
      expect(rows.find((r) => r.id === "fil_u1")).toMatchObject({ entity: null, project: null });
    });

    it("puts other files under a module folder and the Dhaka month", async () => {
      await addFiles([
        { id: "fil_m1", ownerModule: "card", filename: "shot.png", createdAt: Date.parse("2026-11-30T19:00:00Z") },
        { id: "fil_m2", ownerModule: "fund_call", filename: "call.pdf", createdAt: Date.parse("2026-11-30T17:59:00Z") },
      ]);
      const rows = await allRows();
      expect(rows.find((r) => r.id === "fil_m1")!.path).toBe("Projects/2026-12/fil_m1-shot.png");
      expect(rows.find((r) => r.id === "fil_m2")!.path).toBe("Fund tracker/2026-11/fil_m2-call.pdf");
    });

    it("cleans names for every system", async () => {
      await addDoc("ldoc_clean001", { title: "CON", categoryId: "lcat_other", entityScope: "lab" });
      await addDoc("ldoc_clean002", { title: "a/b: c*?", categoryId: "lcat_other", entityScope: "lab" });
      await addFiles([
        { id: "fil_c1", ownerModule: "library", filename: "x.pdf", createdAt: BASE + 6_000_000 },
        { id: "fil_c2", ownerModule: "library", filename: "x.pdf", createdAt: BASE + 6_000_001 },
        { id: "fil_c3", ownerModule: "chat", filename: "a/b:c.png", createdAt: BASE + 6_000_002 },
      ]);
      await link("ldoc_clean001", "fil_c1");
      await link("ldoc_clean002", "fil_c2");
      const rows = await allRows();
      expect(rows.find((r) => r.id === "fil_c1")!.path).toBe("Library/Lab/Other/CON_ (v1).pdf");
      expect(rows.find((r) => r.id === "fil_c2")!.path).toBe("Library/Lab/Other/a-b- c-- (v1).pdf");
      expect(rows.find((r) => r.id === "fil_c3")!.path).toBe("Chat/2020-01/fil_c3-a-b-c.png");
    });

    it("adds the document id suffix only when the same entity and category share a title", async () => {
      await addDoc("ldoc_same00aaa111", { title: "Twin", categoryId: "lcat_nda", entityScope: "lab" });
      await addDoc("ldoc_same00bbb222", { title: "twin", categoryId: "lcat_nda", entityScope: "lab" });
      await addDoc("ldoc_same00ccc333", { title: "Twin", categoryId: "lcat_nda", entityScope: "solutions" });
      await addFiles([
        { id: "fil_s1", ownerModule: "library", filename: "a.pdf", createdAt: BASE + 7_000_000 },
        { id: "fil_s2", ownerModule: "library", filename: "b.pdf", createdAt: BASE + 7_000_001 },
        { id: "fil_s3", ownerModule: "library", filename: "c.pdf", createdAt: BASE + 7_000_002 },
      ]);
      await link("ldoc_same00aaa111", "fil_s1");
      await link("ldoc_same00bbb222", "fil_s2");
      await link("ldoc_same00ccc333", "fil_s3");
      const rows = await allRows();
      expect(rows.find((r) => r.id === "fil_s1")!.path).toBe("Library/Lab/NDA/Twin (v1) [aaa111].pdf");
      expect(rows.find((r) => r.id === "fil_s2")!.path).toBe("Library/Lab/NDA/twin (v1) [bbb222].pdf");
      expect(rows.find((r) => r.id === "fil_s3")!.path).toBe("Library/Company/NDA/Twin (v1).pdf");
    });
  });

  describe("urls", () => {
    it("issues dl=1 links for confirmed files, leaves out unknown and pending ids, and audits each call", async () => {
      await addFiles([{ id: "fil_url1" }, { id: "fil_url2" }, { id: "fil_url3", confirmedAt: null }]);
      const audited = () => db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "files.urls_issued")).orderBy(desc(schema.auditLog.createdAt));
      const rowsBefore = (await audited()).length;
      const body = { fileIds: ["fil_url1", "fil_url2", "fil_url3", "fil_nope"] };
      const res = await json<FileUrls>("POST", "/api/v1/admin/files/urls", { as: SUPER, body });
      expect(res.urls.map((u) => u.id)).toEqual(["fil_url1", "fil_url2"]);
      for (const u of res.urls) {
        expect(u.url).toContain(`/api/v1/files/${u.id}/blob?exp=`);
        expect(u.url.endsWith("&dl=1")).toBe(true);
      }
      expect(Date.parse(res.expiresAt)).toBeGreaterThan(Date.now());
      const blob = await call("GET", res.urls[0]!.url.replace(/^https?:\/\/[^/]+/, ""));
      expect([200, 404]).toContain(blob.status);
      await json("POST", "/api/v1/admin/files/urls", { as: SUPER, body });
      const audits = await audited();
      expect(audits.length - rowsBefore).toBe(2);
      expect(audits[0]).toMatchObject({ actorId: SUPER, metadata: { count: 2 } });
      expect(audits[0]!.details).toContain("2 files");
    });

    it("validates 1 to 50 ids", async () => {
      const many = Array.from({ length: 51 }, (_, i) => `fil_${i}`);
      expect((await call("POST", "/api/v1/admin/files/urls", { as: SUPER, body: { fileIds: many } })).status).toBe(400);
      expect((await call("POST", "/api/v1/admin/files/urls", { as: SUPER, body: { fileIds: [] } })).status).toBe(400);
      expect((await call("POST", "/api/v1/admin/files/urls", { as: SUPER, body: {} })).status).toBe(400);
      expect((await call("POST", "/api/v1/admin/files/urls", { as: SUPER, body: { fileIds: many.slice(0, 50) } })).status).toBe(200);
    });
  });

  describe("events", () => {
    it("writes an audit row with the file count", async () => {
      expect((await call("POST", "/api/v1/admin/files/events", { as: SUPER, body: { kind: "list_downloaded", fileCount: 120 } })).status).toBe(204);
      expect((await call("POST", "/api/v1/admin/files/events", { as: SUPER, body: { kind: "export_started", fileCount: 1 } })).status).toBe(204);
      const list = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "files.list_downloaded"));
      const start = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "files.export_started"));
      expect(list[0]).toMatchObject({ actorId: SUPER, metadata: { count: 120 } });
      expect(list[0]!.details).toContain("120 files");
      expect(start.find((a) => (a.metadata as { count: number }).count === 1)!.details).toContain("1 file)");
    });

    it("rejects an unknown kind or a bad count", async () => {
      expect((await call("POST", "/api/v1/admin/files/events", { as: SUPER, body: { kind: "other", fileCount: 1 } })).status).toBe(400);
      expect((await call("POST", "/api/v1/admin/files/events", { as: SUPER, body: { kind: "export_started", fileCount: -1 } })).status).toBe(400);
    });
  });
});
