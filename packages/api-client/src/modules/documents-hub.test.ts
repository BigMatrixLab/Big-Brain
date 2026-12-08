import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockDocuments } from "./documents";
import { exportPath, expiryReminderFor, isExpiring, normalizeTags, storedFilesCsv } from "./documents-hub";

const api = createApiClient({ mode: "mock" });

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "none";
  } catch (e) {
    if (e instanceof ApiError) return e.code;
    throw e;
  }
}

beforeEach(() => {
  resetMockDocuments();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_farhan" });
});
afterEach(() => resetMockSettings());

describe("organised hub (mock)", () => {
  it("deletes an ordinary organisation file at once, Superadmins only", async () => {
    expect(await code(api.documents.deleteLibraryItem("lib_09"))).toBe("forbidden");
    setMockSettings({ viewerId: "usr_tanvir" });
    expect(await api.documents.deleteLibraryItem("lib_09")).toEqual({ status: "deleted" });
    expect(await code(api.documents.hubItem("library", "lib_09"))).toBe("not_found");
    expect((await api.documents.hubItems({ limit: 100 })).items.some((i) => i.id === "lib_09")).toBe(false);
  });

  it("never deletes a confidential file for one Superadmin: a different one has to approve", async () => {
    setMockSettings({ viewerId: "usr_tanvir" });
    const asked = await api.documents.deleteLibraryItem("lib_08");
    expect(asked.status).toBe("requested");
    if (asked.status !== "requested") return;
    // Still there, marked as waiting, and listed.
    expect((await api.documents.hubItem("library", "lib_08")).deletion).toMatchObject({ id: asked.request.id, requestedBy: { id: "usr_tanvir" } });
    expect((await api.documents.deletionRequests()).map((r) => r.id)).toEqual([asked.request.id]);
    // Not twice, and not by the one who asked.
    expect(await code(api.documents.deleteLibraryItem("lib_08"))).toBe("conflict");
    expect(await code(api.documents.approveDeletion(asked.request.id))).toBe("forbidden");
    expect(await code(api.documents.declineDeletion(asked.request.id))).toBe("forbidden");
    // The other Superadmin approves.
    setMockSettings({ viewerId: "usr_monir" });
    expect(await code(api.documents.withdrawDeletion(asked.request.id))).toBe("forbidden");
    await api.documents.approveDeletion(asked.request.id);
    expect(await code(api.documents.hubItem("library", "lib_08"))).toBe("not_found");
    expect(await api.documents.deletionRequests()).toEqual([]);
  });

  it("keeps a confidential file when it is declined or withdrawn", async () => {
    setMockSettings({ viewerId: "usr_tanvir" });
    const first = await api.documents.deleteLibraryItem("lib_08");
    if (first.status !== "requested") throw new Error("expected a request");
    await api.documents.withdrawDeletion(first.request.id);
    expect((await api.documents.hubItem("library", "lib_08")).deletion).toBeNull();
    const second = await api.documents.deleteLibraryItem("lib_08");
    if (second.status !== "requested") throw new Error("expected a request");
    setMockSettings({ viewerId: "usr_monir" });
    await api.documents.declineDeletion(second.request.id, "Still needed");
    expect((await api.documents.hubItem("library", "lib_08")).id).toBe("lib_08");
    expect(await code(api.documents.approveDeletion(second.request.id))).toBe("conflict");
  });

  it("hides confidential files from Admins and shows them to Superadmins", async () => {
    const admin = await api.documents.hubItems({ limit: 100 });
    expect(admin.items.some((i) => i.id === "lib_08")).toBe(false);
    setMockSettings({ viewerId: "usr_tanvir" });
    const superadmin = await api.documents.hubItems({ limit: 100 });
    expect(superadmin.total).toBe(admin.total + 1);
    expect((await api.documents.hubCounts()).confidential).toBe(1);
  });

  it("tells the owner when a Superadmin renames their file, and only a Superadmin may", async () => {
    expect(await code(api.documents.updateHubItem({ kind: "upload", id: "upl_01" }, { title: "CV 2026" }))).toBe("forbidden");
    setMockSettings({ viewerId: "usr_tanvir" });
    await api.documents.updateHubItem({ kind: "upload", id: "upl_01" }, { title: "CV 2026", categoryId: "cat_other" });
    setMockSettings({ viewerId: "usr_misbah" });
    const cv = (await api.documents.mine()).uploads.find((u) => u.id === "upl_01");
    expect(cv?.title).toBe("CV 2026");
    expect(cv?.changes?.map((c) => `${c.field}:${c.from}>${c.to}`)).toEqual(["title:CV>CV 2026", "category:Personal files>Other"]);
    await api.documents.dismissFileChanges("upl_01");
    expect((await api.documents.mine()).uploads.find((u) => u.id === "upl_01")?.changes).toBeUndefined();
  });

  it("adds organisation files with versions, and archives in bulk", async () => {
    const item = await api.documents.createLibraryItem({ title: "MoU with BUET", categoryId: "cat_mous", entity: "lab", tags: ["Research"] });
    expect(item.tags).toEqual(["research"]);
    const v2 = await api.documents.addLibraryFile(item.id, { fileName: "a.pdf", size: 10, mimeType: "application/pdf" });
    expect(v2.files.map((f) => f.version)).toEqual([1]);
    const result = await api.documents.bulkHub({ items: [{ kind: "library", id: item.id }, { kind: "issued", id: "doc_s04" }], archived: true });
    expect(result).toEqual({ updated: 1, skipped: 1 });
    expect((await api.documents.hubItems({ view: "archived" })).items.map((i) => i.id)).toEqual([item.id]);
  });

  it("normalises tags and picks the right reminder", () => {
    expect(normalizeTags([" Grant ", "grant", "Two  words"])).toEqual(["grant", "two words"]);
    expect([expiryReminderFor(31), expiryReminderFor(30), expiryReminderFor(8), expiryReminderFor(7), expiryReminderFor(-1)]).toEqual([null, 30, 30, 7, null]);
    expect(isExpiring({ expiresOn: "2026-12-20", archived: false }, "2026-12-04")).toBe(true);
    expect(isExpiring({ expiresOn: "2027-02-20", archived: false }, "2026-12-04")).toBe(false);
  });

  it("keeps history, shows members their projects' files, and meters storage for Superadmins", async () => {
    await api.documents.updateHubItem({ kind: "library", id: "lib_03" }, { tags: ["client"] });
    expect((await api.documents.hubHistory("library", "lib_03"))[0]?.text).toBe("Set the tags to client");
    setMockSettings({ viewerId: "usr_misbah" });
    const projectFiles = (await api.documents.mine()).projectFiles ?? [];
    expect(projectFiles.map((f) => f.id).sort()).toEqual(["lib_03", "lib_09"]);
    // Members download their projects' files like the API allows; others get not found.
    const fileId = projectFiles[0]?.file?.id ?? "";
    await expect(api.documents.libraryFileUrl(fileId, { download: true })).resolves.toMatch(/^blob:/);
    setMockSettings({ viewerId: "usr_nadia" });
    expect(await code(api.documents.libraryFileUrl(fileId, { download: true }))).toBe("not_found");
    setMockSettings({ viewerId: "usr_misbah" });
    expect(await code(api.documents.storage())).toBe("forbidden");
    setMockSettings({ viewerId: "usr_tanvir" });
    const usage = await api.documents.storage();
    expect(usage.usedBytes).toBe(usage.modules.reduce((s, m) => s + m.bytes, 0));
    const files = await api.documents.storedFiles();
    expect(files.find((f) => f.id === "fil_lib_04")?.path).toBe("Lab/Funding/ICT Division grant award letter.pdf");
  });

  it("builds safe export paths and CSV", () => {
    expect(exportPath({ entity: "Lab", folder: "Funding", subfolder: "Grants", title: "Award: final/signed", fileName: "a.PDF", version: 2 })).toBe("Lab/Funding/Grants/Award final signed (v2).pdf");
    expect(storedFilesCsv([{ a: "x,y", b: 'say "hi"' }], ["a", "b"])).toBe('a,b\r\n"x,y","say ""hi"""');
  });
});

describe("explorer (mock)", () => {
  it("files documents in folders, and deleting a folder returns them to the top level", async () => {
    const top = await api.documents.explorer();
    const first = top.files.find((f) => f.kind === "library");
    if (!first) throw new Error("the mock has no organisation file");
    const parent = await api.documents.createExplorerFolder({ name: "Contracts" });
    const child = await api.documents.createExplorerFolder({ name: "2026", parentId: parent.id });
    expect(await code(api.documents.createExplorerFolder({ name: "contracts" }))).toBe("conflict");
    expect(await code(api.documents.updateExplorerFolder(parent.id, { parentId: child.id }))).toBe("invalid_input");

    expect(await api.documents.placeInExplorer({ items: [{ kind: first.kind, id: first.id }], folderId: child.id })).toEqual({ moved: 1 });
    expect((await api.documents.explorer()).files.some((f) => f.id === first.id)).toBe(false);
    const inside = await api.documents.explorer({ folder: child.id });
    expect(inside.files.map((f) => f.id)).toEqual([first.id]);
    expect(inside.folders.find((f) => f.id === parent.id)).toMatchObject({ folderCount: 1, itemCount: 0 });

    expect(await api.documents.deleteExplorerFolder(parent.id)).toEqual({ folders: 2, documents: 1 });
    expect((await api.documents.explorer()).files.some((f) => f.id === first.id)).toBe(true);
    expect(await code(api.documents.explorer({ folder: child.id }))).toBe("not_found");
  });

  it("is shared read-only with people at your level or above, and locks what the viewer cannot open", async () => {
    const mine = await api.documents.explorerShares();
    expect(mine.candidates.some((p) => p.id === "usr_tanvir")).toBe(true);
    // An Admin cannot share with a Member.
    const member = (await api.documents.explorer({})).owner.id;
    expect(member).toBe("usr_farhan");
    const low = mine.candidates.find((p) => p.id === "usr_misbah");
    expect(low).toBeUndefined();
    expect(await code(api.documents.setExplorerShares(["usr_misbah"]))).toBe("invalid_input");

    const folder = await api.documents.createExplorerFolder({ name: "Plans" });
    expect(await code(api.documents.setExplorerShares(["usr_tanvir"]).then(() => api.documents.explorer({ owner: "usr_farhan" })))).toBe("none");
    setMockSettings({ viewerId: "usr_tanvir" });
    const shared = await api.documents.explorer({ owner: "usr_farhan" });
    expect(shared).toMatchObject({ readOnly: true, owner: { id: "usr_farhan" } });
    expect(shared.folders.some((f) => f.id === folder.id)).toBe(true);
    expect((await api.documents.explorerSharedWithMe()).map((o) => o.person.id)).toEqual(["usr_farhan"]);
    expect(await code(api.documents.updateExplorerFolder(folder.id, { name: "Mine now" }))).toBe("not_found");

    // Not shared with anybody else.
    setMockSettings({ viewerId: "usr_monir" });
    expect(await code(api.documents.explorer({ owner: "usr_farhan" }))).toBe("not_found");

    // A Member's explorer, shared with another Member, shows locked documents without a title.
    setMockSettings({ viewerId: "usr_misbah" });
    const own = await api.documents.explorer();
    expect(own.files.length).toBeGreaterThan(0);
    await api.documents.setExplorerShares(["usr_karim"]);
    setMockSettings({ viewerId: "usr_karim" });
    const locked = await api.documents.explorer({ owner: "usr_misbah" });
    expect(locked.files.every((f) => f.locked && f.item === null)).toBe(true);
  });
});
