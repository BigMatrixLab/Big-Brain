import type { AuditEntry, HubItem, Page, ProjectExplorerView, ProjectFile, ProjectFolder, ProjectFolderDeleted } from "@big-brain/types";
import { schema } from "@big-brain/db";
import { SELF } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// The Files tab's folders, shared by a project. Ledger Mobile: Rafi (Lead), Misbah and Karim (Members). Farhan is an
// Admin outside it, Nadia a Member outside it, Tanvir a Superadmin. Its documents from the Documents page are the
// organisation files lib_03 and lib_09.

const P = "prj_ledger";
const MISBAH = "usr_misbah";
const KARIM = "usr_karim";
const ADMIN = "usr_farhan";
const OUTSIDER = "usr_nadia";
const SUPER = "usr_tanvir";

const view = (as: string, folder?: string) => json<ProjectExplorerView>("GET", `/api/v1/projects/${P}/explorer${folder ? `?folder=${folder}` : ""}`, { as });
const folder = (as: string, name: string, parentId: string | null = null) => json<ProjectFolder>("POST", `/api/v1/projects/${P}/folders`, { as, body: { name, parentId }, status: 201 });
const keys = (v: ProjectExplorerView) => v.entries.map((e) => `${e.kind}:${e.id}`);

/** Uploads bytes as `as`, then records them in the Files tab (in a folder when given). */
async function upload(as: string, name: string, folderId: string | null = null): Promise<ProjectFile> {
  const bytes = `bytes of ${name}`;
  const up = await json<{ fileId: string; uploadUrl: string }>("POST", "/api/v1/files/upload-url", {
    as,
    body: { fileName: name, contentType: "text/plain", size: bytes.length, ownerModule: "card" },
  });
  const target = new URL(up.uploadUrl);
  const put = await SELF.fetch(`https://brain.test${target.pathname}${target.search}`, { method: "PUT", headers: { "content-type": "text/plain" }, body: bytes });
  expect(put.status).toBe(200);
  return json<ProjectFile>("POST", `/api/v1/projects/${P}/files`, { as, body: { fileId: up.fileId, folderId }, status: 201 });
}

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(documentsSeed);
});

describe("the Files tab explorer", () => {
  it("shows a confidential document of the project to Superadmins only, as the Documents page does", async () => {
    await db().update(schema.libraryItems).set({ projectId: P }).where(eq(schema.libraryItems.id, "lib_08"));
    expect(keys(await view(SUPER))).toContain("document:lib_08");
    expect(keys(await view(ADMIN))).not.toContain("document:lib_08");
    expect(keys(await view(MISBAH))).not.toContain("document:lib_08");
    const listed = await json<{ items: HubItem[] }>("GET", `/api/v1/projects/${P}/documents`, { as: SUPER });
    expect(listed.items.find((d) => d.id === "lib_08")).toMatchObject({ confidential: true });
    expect((await json<{ items: HubItem[] }>("GET", `/api/v1/projects/${P}/documents`, { as: MISBAH })).items.map((d) => d.id)).toEqual(expect.arrayContaining(["lib_03", "lib_09"]));
    expect((await json<{ items: HubItem[] }>("GET", `/api/v1/projects/${P}/documents`, { as: MISBAH })).items.some((d) => d.id === "lib_08")).toBe(false);
    // Only Superadmins may file it.
    expect((await call("POST", `/api/v1/projects/${P}/explorer/place`, { as: MISBAH, body: { items: [{ kind: "document", id: "lib_08" }], folderId: null } })).status).toBe(404);
    await db().update(schema.libraryItems).set({ projectId: null }).where(eq(schema.libraryItems.id, "lib_08"));
  });

  it("shows the project's files and its documents from the Documents page to everyone in it", async () => {
    const top = await view(MISBAH);
    expect(top).toMatchObject({ folderId: null });
    expect(keys(top)).toEqual(expect.arrayContaining(["document:lib_03", "document:lib_09"]));
    // An Admin outside the project sees it too; somebody outside it does not, and nobody signed out.
    expect(keys(await view(ADMIN))).toContain("document:lib_03");
    expect((await call("GET", `/api/v1/projects/${P}/explorer`, { as: OUTSIDER })).status).toBe(403);
    expect((await call("GET", `/api/v1/projects/${P}/explorer`)).status).toBe(401);
    // Another project's documents stay out.
    expect(keys(top)).not.toContain("document:lib_04");
  });
});

describe("folders", () => {
  it("are made, nested and renamed by anyone in the project, with a name free once per level", async () => {
    const a = await folder(KARIM, "Contracts");
    const b = await folder(MISBAH, "2026", a.id);
    expect(b.parentId).toBe(a.id);
    expect((await call("POST", `/api/v1/projects/${P}/folders`, { as: MISBAH, body: { name: "contracts" } })).status).toBe(409);
    expect((await call("POST", `/api/v1/projects/${P}/folders`, { as: MISBAH, body: { name: "  " } })).status).toBe(400);
    expect((await call("POST", `/api/v1/projects/${P}/folders`, { as: OUTSIDER, body: { name: "Mine" } })).status).toBe(403);
    const renamed = await json<ProjectFolder>("PATCH", `/api/v1/projects/${P}/folders/${b.id}`, { as: KARIM, body: { name: "Signed 2026" } });
    expect(renamed.name).toBe("Signed 2026");
    // Everyone in the project sees the same tree.
    expect((await view(ADMIN)).folders.find((f) => f.id === a.id)).toMatchObject({ folderCount: 1 });
  });

  it("cannot go inside themselves, or be reached from another project", async () => {
    const a = await folder(MISBAH, "Loop A");
    const b = await folder(MISBAH, "Loop B", a.id);
    expect((await call("PATCH", `/api/v1/projects/${P}/folders/${a.id}`, { as: MISBAH, body: { parentId: b.id } })).status).toBe(400);
    expect((await call("PATCH", `/api/v1/projects/prj_scriptor/folders/${a.id}`, { as: MISBAH, body: { name: "Moved" } })).status).toBe(404);
    expect((await call("GET", `/api/v1/projects/prj_scriptor/explorer?folder=${a.id}`, { as: MISBAH })).status).toBe(404);
  });

  it("take uploads and documents, and a file or document sits in one folder", async () => {
    const box = await folder(MISBAH, "Invoices");
    const file = await upload(MISBAH, "ledger-budget.txt", box.id);
    const moved = await json<{ moved: number }>("POST", `/api/v1/projects/${P}/explorer/place`, { as: KARIM, body: { items: [{ kind: "document", id: "lib_09" }], folderId: box.id } });
    expect(moved.moved).toBe(1);

    const inside = await view(MISBAH, box.id);
    expect(keys(inside).sort()).toEqual([`file:${file.id}`, "document:lib_09"].sort());
    expect(inside.folders.find((f) => f.id === box.id)).toMatchObject({ itemCount: 2, fileCount: 1, documentCount: 1 });
    expect(keys(await view(MISBAH))).not.toContain("document:lib_09");

    // Back to the top level, then in again.
    await json("POST", `/api/v1/projects/${P}/explorer/place`, { as: MISBAH, body: { items: [{ kind: "file", id: file.id }], folderId: null } });
    expect(keys(await view(MISBAH))).toContain(`file:${file.id}`);
    await json("POST", `/api/v1/projects/${P}/explorer/place`, { as: MISBAH, body: { items: [{ kind: "file", id: file.id }], folderId: box.id } });

    // Only this project's files and documents, and only by people who can edit it.
    expect((await call("POST", `/api/v1/projects/${P}/explorer/place`, { as: MISBAH, body: { items: [{ kind: "document", id: "lib_04" }], folderId: box.id } })).status).toBe(404);
    expect((await call("POST", `/api/v1/projects/${P}/explorer/place`, { as: OUTSIDER, body: { items: [{ kind: "document", id: "lib_03" }], folderId: box.id } })).status).toBe(403);
    expect((await call("POST", `/api/v1/projects/${P}/explorer/place`, { as: MISBAH, body: { items: [], folderId: box.id } })).status).toBe(400);

    // Deleting the file in Files takes it out of the folder's count.
    expect((await call("DELETE", `/api/v1/projects/${P}/files/${file.id}`, { as: MISBAH })).status).toBe(204);
    expect((await view(MISBAH, box.id)).folders.find((f) => f.id === box.id)).toMatchObject({ fileCount: 0, documentCount: 1 });
  });
});

describe("deleting a folder", () => {
  it("deletes its files only when confirmed, never a document, and is audited", async () => {
    const parent = await folder(MISBAH, "Old drafts");
    const child = await folder(MISBAH, "Older", parent.id);
    const kept = await upload(MISBAH, "draft-a.txt", parent.id);
    const deep = await upload(MISBAH, "draft-b.txt", child.id);
    await json("POST", `/api/v1/projects/${P}/explorer/place`, { as: MISBAH, body: { items: [{ kind: "document", id: "lib_03" }], folderId: child.id } });

    // Not confirmed: refused, nothing changes.
    const unconfirmed = await call("DELETE", `/api/v1/projects/${P}/folders/${parent.id}`, { as: MISBAH });
    expect(unconfirmed.status).toBe(409);
    expect((await view(MISBAH, parent.id)).entries).toHaveLength(1);

    // Karim did not upload them: he cannot delete them, so he cannot delete the folder with them.
    expect((await call("DELETE", `/api/v1/projects/${P}/folders/${parent.id}?files=delete`, { as: KARIM })).status).toBe(403);

    const gone = await json<ProjectFolderDeleted>("DELETE", `/api/v1/projects/${P}/folders/${parent.id}?files=delete`, { as: MISBAH });
    expect(gone).toEqual({ folders: 2, files: 2, documents: 1 });

    // The files left the project; the document is back at the top level and still on the Documents page.
    const files = await json<{ items: ProjectFile[] }>("GET", `/api/v1/projects/${P}/files`, { as: MISBAH });
    expect(files.items.some((f) => f.id === kept.id || f.id === deep.id)).toBe(false);
    const top = await view(MISBAH);
    expect(keys(top)).toContain("document:lib_03");
    expect(top.folders.some((f) => f.id === parent.id || f.id === child.id)).toBe(false);
    expect(await json<HubItem>("GET", "/api/v1/hub/items/library/lib_03", { as: ADMIN })).toMatchObject({ id: "lib_03", archived: false });

    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=100", { as: SUPER });
    expect(log.items.find((e) => e.action === "project.folder_deleted")).toMatchObject({ target: { id: parent.id } });
  });

  it("with only documents in it needs no confirming, and an Admin may delete anyone's files with it", async () => {
    const docs = await folder(KARIM, "Agreements");
    await json("POST", `/api/v1/projects/${P}/explorer/place`, { as: KARIM, body: { items: [{ kind: "document", id: "lib_03" }], folderId: docs.id } });
    expect(await json<ProjectFolderDeleted>("DELETE", `/api/v1/projects/${P}/folders/${docs.id}`, { as: KARIM })).toEqual({ folders: 1, files: 0, documents: 1 });
    // Soft delete: the row stays, marked with who and when, and the folder is gone from the API.
    const kept = await db().select().from(schema.projectFolders).where(eq(schema.projectFolders.id, docs.id)).get();
    expect(kept?.deletedAt).toBeGreaterThan(0);
    expect(kept?.deletedBy).toBe(KARIM);
    expect((await call("PATCH", `/api/v1/projects/${P}/folders/${docs.id}`, { as: KARIM, body: { name: "Back" } })).status).toBe(404);

    const theirs = await folder(MISBAH, "Misbah's");
    await upload(MISBAH, "notes.txt", theirs.id);
    expect(await json<ProjectFolderDeleted>("DELETE", `/api/v1/projects/${P}/folders/${theirs.id}?files=delete`, { as: ADMIN })).toEqual({ folders: 1, files: 1, documents: 0 });
  });
});
