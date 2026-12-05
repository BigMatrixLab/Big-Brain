import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { fakePdf } from "./library-fixtures";
import { resetMockLibrary } from "./library";

const api = createApiClient({ mode: "mock" });
const lib = api.library;
const as = (viewerId: string) => setMockSettings({ viewerId });

const pdf = (label = "x") => fakePdf(label);
const base = { title: "NDA with Grameenphone", categoryId: "lcat_nda", entityScope: "solutions" as const, file: pdf(), fileName: "gp-nda.pdf" };

beforeEach(() => {
  resetMockLibrary();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_farhan" });
});
afterEach(() => resetMockSettings());

describe("library: access and visibility", () => {
  it("gives Admins and Superadmins manage rights", async () => {
    await expect(lib.access()).resolves.toEqual({ canView: true, canManage: true });
    as("usr_tanvir");
    await expect(lib.access()).resolves.toEqual({ canView: true, canManage: true });
  });

  it("lets a Member view but not manage", async () => {
    as("usr_misbah");
    await expect(lib.access()).resolves.toEqual({ canView: true, canManage: false });
    as("usr_tahmina"); // not on prj_scriptor
    await expect(lib.access()).resolves.toEqual({ canView: false, canManage: false });
  });

  it("shows a Member only the non-confidential document of their project", async () => {
    as("usr_misbah");
    const page = await lib.list();
    expect(page.items.map((d) => d.id)).toEqual(["lib_contract_scriptor"]);
    await expect(lib.get("lib_contract_scriptor")).resolves.toMatchObject({ project: { id: "prj_scriptor" } });
    await expect(lib.get("lib_nda_pathao")).rejects.toMatchObject({ code: "not_found" });
    await expect(lib.get("lib_disb_tranche1")).rejects.toMatchObject({ code: "not_found" });
    await expect(lib.list({ archived: true })).resolves.toMatchObject({ items: [] });
  });

  it("hides a document from a Member once it is archived", async () => {
    await lib.archive("lib_contract_scriptor");
    as("usr_misbah");
    await expect(lib.get("lib_contract_scriptor")).rejects.toMatchObject({ code: "not_found" });
    await expect(lib.access()).resolves.toMatchObject({ canView: false });
  });

  it("refuses every write to a Member", async () => {
    as("usr_misbah");
    await expect(lib.create(base)).rejects.toMatchObject({ code: "forbidden" });
    await expect(lib.update("lib_contract_scriptor", { title: "x" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(lib.addVersion("lib_contract_scriptor", { file: pdf(), fileName: "a.pdf" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(lib.archive("lib_contract_scriptor")).rejects.toMatchObject({ code: "forbidden" });
    await expect(lib.restore("lib_contract_scriptor")).rejects.toMatchObject({ code: "forbidden" });
    await expect(lib.createCategory("Policy")).rejects.toMatchObject({ code: "forbidden" });
    await expect(lib.updateCategory("lcat_nda", { retired: true })).rejects.toMatchObject({ code: "forbidden" });
    await expect(lib.categories()).resolves.toHaveLength(8);
  });
});

describe("library: fixtures and list", () => {
  it("has one document per category with the planned mix", async () => {
    const { items } = await lib.list();
    expect(items).toHaveLength(8);
    expect(new Set(items.map((d) => d.category.id)).size).toBe(8);
    expect(items.filter((d) => d.expiryStatus === "soon")).toHaveLength(2);
    expect(items.filter((d) => d.expiryStatus === "expired")).toHaveLength(1);
    expect(items.filter((d) => d.confidential)).toHaveLength(1);
    expect(items.filter((d) => d.project?.id === "prj_scriptor" && !d.confidential)).toHaveLength(1);
    expect(items.filter((d) => d.opportunity)).toHaveLength(1);
    expect(new Set(items.map((d) => d.entityScope))).toEqual(new Set(["solutions", "lab", null]));
    expect(items.every((d) => d.current && d.versionCount >= 1 && d.versionCount <= 2)).toBe(true);
    const sorted = [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    expect(items.map((d) => d.id)).toEqual(sorted.map((d) => d.id));
  });

  it("works out expiry on the Dhaka day", async () => {
    const { items } = await lib.list();
    const nda = items.find((d) => d.id === "lib_nda_pathao");
    expect(nda).toMatchObject({ daysToExpiry: 12, expiryStatus: "soon" });
    expect(items.find((d) => d.id === "lib_other_tradelicence")).toMatchObject({ daysToExpiry: -20, expiryStatus: "expired" });
    expect(items.find((d) => d.id === "lib_fundapp_asr")).toMatchObject({ daysToExpiry: null, expiryStatus: "none" });
    expect(items.find((d) => d.id === "lib_contract_scriptor")?.expiryStatus).toBe("ok");
  });

  it("filters by entity, where both-scoped documents match either entity", async () => {
    const solutions = (await lib.list({ entity: "solutions" })).items;
    expect(solutions.every((d) => d.entityScope === "solutions" || d.entityScope === null)).toBe(true);
    expect(solutions.some((d) => d.entityScope === null)).toBe(true);
    const lab = (await lib.list({ entity: "lab" })).items;
    expect(lab.every((d) => d.entityScope !== "solutions")).toBe(true);
    const both = (await lib.list({ entity: "both" })).items;
    expect(both.map((d) => d.id)).toEqual(["lib_other_tradelicence"]);
  });

  it("filters by category, project, tag and expiring, leaving out expired ones", async () => {
    expect((await lib.list({ category: "lcat_nda" })).items.map((d) => d.id)).toEqual(["lib_nda_pathao"]);
    expect((await lib.list({ project: "prj_scriptor" })).items.map((d) => d.id)).toEqual(["lib_contract_scriptor"]);
    expect((await lib.list({ tag: "GRANT" })).items).toHaveLength(3);
    const expiring = (await lib.list({ expiring: 30 })).items;
    expect(expiring.map((d) => d.id).sort()).toEqual(["lib_fund_ict_award", "lib_nda_pathao"]);
  });

  it("searches title, counterparty, notes and tags without regard to case", async () => {
    expect((await lib.list({ q: "pathao" })).items.map((d) => d.id)).toEqual(["lib_nda_pathao"]);
    expect((await lib.list({ q: "BUET" })).items.map((d) => d.id)).toEqual(["lib_mou_buet"]);
    expect((await lib.list({ q: "three month support" })).items.map((d) => d.id)).toEqual(["lib_contract_scriptor"]);
    expect((await lib.list({ q: "renewal" })).items.map((d) => d.id)).toEqual(["lib_other_tradelicence"]);
    expect((await lib.list({ q: "nothing matches this" })).items).toEqual([]);
  });

  it("lists archived documents only when asked", async () => {
    await lib.archive("lib_nda_pathao");
    expect((await lib.list()).items.some((d) => d.id === "lib_nda_pathao")).toBe(false);
    expect((await lib.list({ archived: true })).items.map((d) => d.id)).toEqual(["lib_nda_pathao"]);
  });

  it("pages 50 at a time with a cursor", async () => {
    for (let i = 0; i < 52; i++) await lib.create({ ...base, title: `Bulk ${i}` });
    const first = await lib.list();
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();
    const second = await lib.list({ cursor: first.nextCursor ?? undefined });
    expect(second.items).toHaveLength(10);
    expect(second.nextCursor).toBeNull();
    const ids = new Set([...first.items, ...second.items].map((d) => d.id));
    expect(ids.size).toBe(60);
    await expect(lib.list({ cursor: "abc" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("returns an empty page in the empty scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(lib.list()).resolves.toEqual({ items: [], nextCursor: null });
  });
});

describe("library: versions and files", () => {
  it("opens every seeded version through a blob link", async () => {
    const doc = await lib.get("lib_mou_buet");
    expect(doc.versions.map((v) => v.version)).toEqual([2, 1]);
    for (const v of doc.versions) await expect(lib.fileUrl(doc.id, v.id)).resolves.toMatch(/^blob:/);
    await expect(lib.fileUrl(doc.id, "nope")).rejects.toMatchObject({ code: "not_found" });
  });

  it("numbers new versions one after the other and makes the newest current", async () => {
    const created = await lib.create({ ...base, versionNote: "First draft" });
    expect(created.versions).toHaveLength(1);
    expect(created.current).toMatchObject({ version: 1, fileName: "gp-nda.pdf", note: "First draft" });
    const v2 = await lib.addVersion(created.id, { file: pdf(), fileName: "gp-nda-v2.pdf", note: "Signed" });
    const v3 = await lib.addVersion(created.id, { file: pdf(), fileName: "gp-nda-v3.pdf" });
    expect(v2.current?.version).toBe(2);
    expect(v3.versions.map((v) => v.version)).toEqual([3, 2, 1]);
    expect(v3.current).toMatchObject({ version: 3, note: null });
    expect(v3.versionCount).toBe(3);
    await expect(lib.fileUrl(v3.id, v3.versions[0]?.id ?? "")).resolves.toMatch(/^blob:/);
  });

  it("rejects files over 25 MB", async () => {
    const big = new Blob([new Uint8Array(25 * 1024 * 1024 + 1)]);
    await expect(lib.create({ ...base, file: big })).rejects.toMatchObject({ code: "invalid_input", message: "Choose a file of 25 MB or less." });
    await expect(lib.addVersion("lib_nda_pathao", { file: big, fileName: "big.pdf" })).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("library: writes and history", () => {
  it("records created, edited (changed fields only), version_added, archived and restored", async () => {
    const created = await lib.create({ ...base, tags: ["telecom"], counterparty: "Grameenphone Ltd" });
    expect(created.history.map((h) => h.action)).toEqual(["created"]);
    const edited = await lib.update(created.id, { title: "NDA with GP", counterparty: "Grameenphone Ltd", notes: "Mutual" });
    expect(edited.title).toBe("NDA with GP");
    expect(edited.history[0]).toMatchObject({ action: "edited", oldValue: { title: base.title, notes: null }, newValue: { title: "NDA with GP", notes: "Mutual" } });
    const added = await lib.addVersion(created.id, { file: pdf(), fileName: "v2.pdf" });
    expect(added.history[0]).toMatchObject({ action: "version_added", newValue: { version: 2 } });
    const archived = await lib.archive(created.id);
    expect(archived.archivedAt).not.toBeNull();
    expect(archived.archivedBy).toMatchObject({ id: "usr_farhan" });
    const restored = await lib.restore(created.id);
    expect(restored.archivedAt).toBeNull();
    expect(restored.history.map((h) => h.action)).toEqual(["restored", "archived", "version_added", "edited", "created"]);
    expect(restored.history.every((h) => h.by.id === "usr_farhan")).toBe(true);
  });

  it("bumps updatedAt and puts the document first in the list", async () => {
    const before = (await lib.get("lib_mou_buet")).updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    const after = await lib.update("lib_mou_buet", { tags: ["university", "research", "bangla"] });
    expect(after.updatedAt > before).toBe(true);
    expect((await lib.list()).items[0]?.id).toBe("lib_mou_buet");
  });

  it("writes no history when nothing changed", async () => {
    const before = await lib.get("lib_nda_pathao");
    const after = await lib.update("lib_nda_pathao", { title: before.title });
    expect(after.history).toHaveLength(before.history.length);
    expect(after.updatedAt).toBe(before.updatedAt);
  });

  it("refuses archiving twice and restoring an active document", async () => {
    await expect(lib.restore("lib_nda_pathao")).rejects.toMatchObject({ code: "conflict" });
    await lib.archive("lib_nda_pathao");
    await expect(lib.archive("lib_nda_pathao")).rejects.toMatchObject({ code: "conflict" });
  });

  it("returns not found for an unknown document", async () => {
    await expect(lib.update("nope", { title: "x" })).rejects.toMatchObject({ code: "not_found" });
    await expect(lib.get("nope")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("library: validation", () => {
  it("says how to fix a bad document", async () => {
    await expect(lib.create({ ...base, title: "  " })).rejects.toMatchObject({ code: "invalid_input", message: "Enter a title, such as NDA with Acme." });
    await expect(lib.create({ ...base, signedOn: "20 Nov 2026" })).rejects.toMatchObject({ message: "Use a date like 2026-11-20." });
    await expect(lib.create({ ...base, signedOn: "2026-11-20", expiresOn: "2026-11-01" })).rejects.toMatchObject({ message: "Pick an expiry date on or after the signed date." });
    await expect(lib.create({ ...base, categoryId: "lcat_missing" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(lib.create({ ...base, projectId: "prj_missing" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(lib.create({ ...base, tags: Array.from({ length: 21 }, (_, i) => `t${i}`) })).rejects.toMatchObject({ message: "Use up to 20 tags." });
  });

  it("checks edits, including dates against the stored ones", async () => {
    await expect(lib.update("lib_nda_pathao", {})).rejects.toMatchObject({ message: "Change at least one field." });
    await expect(lib.update("lib_nda_pathao", { expiresOn: "2000-01-01" })).rejects.toMatchObject({ message: "Pick an expiry date on or after the signed date." });
    const cleared = await lib.update("lib_nda_pathao", { expiresOn: null });
    expect(cleared).toMatchObject({ expiresOn: null, expiryStatus: "none" });
  });

  it("links a project and a funding call by their ids", async () => {
    const doc = await lib.create({ ...base, projectId: "prj_scriptor", opportunityId: "opp_asr" });
    expect(doc.project).toEqual({ id: "prj_scriptor", name: "Scriptor" });
    expect(doc.opportunity).toEqual({ id: "opp_asr", title: "Speech data for Bangla ASR" });
    expect(doc.confidential).toBe(false);
    expect(doc.tags).toEqual([]);
  });
});

describe("library: categories", () => {
  it("lists the eight seeded categories by position", async () => {
    const cats = await lib.categories();
    expect(cats.map((c) => c.name)).toEqual(["MoU", "NDA", "Contract", "Funding application", "Funding document", "Disbursement form", "Invoice", "Other"]);
    expect(cats.map((c) => c.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(cats.every((c) => !c.retired)).toBe(true);
  });

  it("adds a category at the end and rejects duplicates in any case", async () => {
    const policy = await lib.createCategory("  Policy ");
    expect(policy).toMatchObject({ name: "Policy", position: 8, retired: false });
    await expect(lib.createCategory("policy")).rejects.toMatchObject({ code: "conflict" });
    await expect(lib.createCategory("mou")).rejects.toMatchObject({ code: "conflict" });
    await expect(lib.createCategory("")).rejects.toMatchObject({ code: "invalid_input", message: "Enter a category name." });
  });

  it("renames, moves and retires, and blocks a rename onto another name", async () => {
    await expect(lib.updateCategory("lcat_nda", { name: "contract" })).rejects.toMatchObject({ code: "conflict" });
    await expect(lib.updateCategory("lcat_nda", { name: "NDA" })).resolves.toMatchObject({ name: "NDA" });
    await expect(lib.updateCategory("lcat_nda", {})).rejects.toMatchObject({ message: "Change at least one field." });
    await expect(lib.updateCategory("lcat_missing", { name: "x" })).rejects.toMatchObject({ code: "not_found" });
    await lib.updateCategory("lcat_other", { position: 0 });
    expect((await lib.categories()).map((c) => c.id).slice(0, 2).sort()).toEqual(["lcat_mou", "lcat_other"]);
  });

  it("keeps retired categories on old documents but refuses them for new ones", async () => {
    await lib.updateCategory("lcat_nda", { retired: true });
    expect((await lib.categories()).find((c) => c.id === "lcat_nda")?.retired).toBe(true);
    await expect(lib.get("lib_nda_pathao")).resolves.toMatchObject({ category: { id: "lcat_nda", name: "NDA" } });
    await expect(lib.create(base)).rejects.toMatchObject({ code: "invalid_input" });
    await expect(lib.update("lib_mou_buet", { categoryId: "lcat_nda" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(lib.update("lib_nda_pathao", { notes: "still editable" })).resolves.toMatchObject({ notes: "still editable" });
    await lib.updateCategory("lcat_nda", { retired: false });
    await expect(lib.create(base)).resolves.toMatchObject({ category: { id: "lcat_nda" } });
  });
});
