import type { AuditEntry, ExplorerFolder, ExplorerShareOwner, ExplorerShares, ExplorerView, Notification, Page } from "@big-brain/types";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { call, json, seedModule, seedPeople } from "./helpers";

// The Documents explorer: personal folders over the documents a person can see, shared read-only with people at their level or above.
// Seed people: Tanvir and Dr Monir (Superadmins), Farhan (Admin), Misbah, Karim and Nadia (Members).

const SUPER = "usr_tanvir";
const SUPER_2 = "usr_monir";
const ADMIN = "usr_farhan";
const MEMBER = "usr_misbah";
const MEMBER_2 = "usr_karim";

const view = (as: string, query = "") => json<ExplorerView>("GET", `/api/v1/explorer${query}`, { as });
const folder = (as: string, name: string, parentId: string | null = null) => json<ExplorerFolder>("POST", "/api/v1/explorer/folders", { as, body: { name, parentId }, status: 201 });
const keys = (v: ExplorerView) => v.files.map((f) => `${f.kind}:${f.id}`);
const share = (as: string, userIds: string[]) => call("PUT", "/api/v1/explorer/shares", { as, body: { userIds } });

beforeAll(async () => {
  await seedPeople();
  await seedModule(documentsSeed);
});

describe("what each person has to file", () => {
  it("is only their own letters and files for a Member, with no drafts", async () => {
    const mine = await view(MEMBER);
    expect(mine).toMatchObject({ readOnly: false, folderId: null, owner: { id: MEMBER } });
    expect(mine.files.length).toBeGreaterThan(0);
    expect(mine.files.every((f) => !f.locked && f.item?.person?.id === MEMBER && f.kind !== "library" && f.item.status !== "draft")).toBe(true);
  });

  it("is everything the Hub shows for an Admin, and confidential files only for a Superadmin", async () => {
    const admin = await view(ADMIN);
    const superadmin = await view(SUPER);
    expect(admin.files.some((f) => f.kind === "library")).toBe(true);
    expect(admin.files.some((f) => f.item?.confidential)).toBe(false);
    expect(superadmin.files.some((f) => f.item?.confidential)).toBe(true);
    expect(admin.files.every((f) => f.item?.status !== "draft" && !f.item?.archived)).toBe(true);
  });

  it("needs a signed-in person", async () => {
    expect((await call("GET", "/api/v1/explorer")).status).toBe(401);
  });
});

describe("folders", () => {
  it("are created, nested and renamed, and a name is free once per level", async () => {
    const a = await folder(ADMIN, "Contracts");
    const b = await folder(ADMIN, "2026", a.id);
    expect(b.parentId).toBe(a.id);
    // The same name at the same level is refused (any case); the same name at another level is fine.
    expect((await call("POST", "/api/v1/explorer/folders", { as: ADMIN, body: { name: "contracts" } })).status).toBe(409);
    await folder(ADMIN, "Contracts", a.id);
    const renamed = await json<ExplorerFolder>("PATCH", `/api/v1/explorer/folders/${b.id}`, { as: ADMIN, body: { name: "Signed 2026" } });
    expect(renamed.name).toBe("Signed 2026");
    const tree = (await view(ADMIN)).folders;
    expect(tree.find((f) => f.id === a.id)).toMatchObject({ folderCount: 2 });
    // An empty name is refused.
    expect((await call("POST", "/api/v1/explorer/folders", { as: ADMIN, body: { name: "  " } })).status).toBe(400);
  });

  it("cannot go inside themselves, or be reached by somebody else", async () => {
    const a = await folder(ADMIN, "Loop A");
    const b = await folder(ADMIN, "Loop B", a.id);
    expect((await call("PATCH", `/api/v1/explorer/folders/${a.id}`, { as: ADMIN, body: { parentId: b.id } })).status).toBe(400);
    expect((await call("PATCH", `/api/v1/explorer/folders/${a.id}`, { as: SUPER, body: { name: "Mine now" } })).status).toBe(404);
    expect((await call("DELETE", `/api/v1/explorer/folders/${a.id}`, { as: SUPER })).status).toBe(404);
    expect((await call("POST", "/api/v1/explorer/folders", { as: SUPER, body: { name: "Inside theirs", parentId: a.id } })).status).toBe(404);
  });

  it("file documents, and deleting one returns its documents to the top level", async () => {
    const parent = await folder(MEMBER, "Letters");
    const child = await folder(MEMBER, "Old", parent.id);
    const top = await view(MEMBER);
    const [first, second] = top.files;
    if (!first || !second) throw new Error("the seed has no documents for Misbah");
    const moved = await json<{ moved: number }>("POST", "/api/v1/explorer/place", { as: MEMBER, body: { items: [{ kind: first.kind, id: first.id }], folderId: parent.id } });
    expect(moved.moved).toBe(1);
    await json("POST", "/api/v1/explorer/place", { as: MEMBER, body: { items: [{ kind: second.kind, id: second.id }], folderId: child.id } });

    // They leave the top level and show up in their folder, with the count on the tree.
    expect(keys(await view(MEMBER))).not.toContain(`${first.kind}:${first.id}`);
    const inParent = await view(MEMBER, `?folder=${parent.id}`);
    expect(keys(inParent)).toEqual([`${first.kind}:${first.id}`]);
    expect(inParent.folders.find((f) => f.id === parent.id)).toMatchObject({ itemCount: 1, folderCount: 1 });

    // Moving it again to another folder replaces the old place (a document sits in one folder).
    await json("POST", "/api/v1/explorer/place", { as: MEMBER, body: { items: [{ kind: first.kind, id: first.id }], folderId: child.id } });
    expect(keys(await view(MEMBER, `?folder=${child.id}`)).sort()).toEqual([`${first.kind}:${first.id}`, `${second.kind}:${second.id}`].sort());

    // Deleting the parent removes both folders and deletes no document.
    const gone = await json<{ folders: number; documents: number }>("DELETE", `/api/v1/explorer/folders/${parent.id}`, { as: MEMBER });
    expect(gone).toEqual({ folders: 2, documents: 2 });
    const after = await view(MEMBER);
    expect(keys(after)).toEqual(expect.arrayContaining([`${first.kind}:${first.id}`, `${second.kind}:${second.id}`]));
    expect(after.folders.some((f) => f.id === parent.id || f.id === child.id)).toBe(false);
    expect((await call("GET", `/api/v1/explorer?folder=${parent.id}`, { as: MEMBER })).status).toBe(404);
  });

  it("only take documents the person can see, into a folder that is theirs", async () => {
    const mine = await folder(MEMBER, "Mine");
    const adminDocs = (await view(ADMIN)).files.find((f) => f.kind === "library");
    if (!adminDocs) throw new Error("the seed has no organisation file");
    const own = (await view(MEMBER)).files[0];
    if (!own) throw new Error("the seed has no documents for Misbah");
    // A Member cannot file an organisation file, and nobody files into somebody else's folder.
    expect((await call("POST", "/api/v1/explorer/place", { as: MEMBER, body: { items: [{ kind: "library", id: adminDocs.id }], folderId: mine.id } })).status).toBe(404);
    expect((await call("POST", "/api/v1/explorer/place", { as: ADMIN, body: { items: [{ kind: own.kind, id: own.id }], folderId: mine.id } })).status).toBe(404);
    expect((await call("POST", "/api/v1/explorer/place", { as: MEMBER, body: { items: [], folderId: mine.id } })).status).toBe(400);
  });
});

describe("sharing", () => {
  it("is for people at your level or above, and nobody sees an explorer that was not shared", async () => {
    const mine = await folder(ADMIN, "Shared Plans");
    expect((await call("GET", `/api/v1/explorer?owner=${ADMIN}`, { as: SUPER })).status).toBe(404);
    expect((await call("GET", `/api/v1/explorer?owner=${ADMIN}`, { as: MEMBER })).status).toBe(404);

    // An Admin cannot share with a Member, nor a Superadmin with an Admin.
    const low = await share(ADMIN, [MEMBER]);
    expect(low.status).toBe(400);
    expect((await low.json()) as { error?: { message?: string } }).toMatchObject({ error: { message: expect.stringContaining("level or above") } });
    expect((await share(SUPER, [ADMIN])).status).toBe(400);
    expect((await share(ADMIN, ["usr_missing"])).status).toBe(404);

    // An Admin can share with another Superadmin, who then sees the folders (read-only).
    const result = await json<ExplorerShares>("PUT", "/api/v1/explorer/shares", { as: ADMIN, body: { userIds: [SUPER_2] } });
    expect(result.shares.map((s) => s.person.id)).toEqual([SUPER_2]);
    const theirs = await view(SUPER_2, `?owner=${ADMIN}`);
    expect(theirs).toMatchObject({ readOnly: true, owner: { id: ADMIN } });
    expect(theirs.folders.some((f) => f.id === mine.id)).toBe(true);
    expect((await call("GET", `/api/v1/explorer?owner=${ADMIN}`, { as: SUPER })).status).toBe(404);

    // The viewer cannot change it.
    expect((await call("PATCH", `/api/v1/explorer/folders/${mine.id}`, { as: SUPER_2, body: { name: "Mine now" } })).status).toBe(404);
    expect((await call("POST", "/api/v1/explorer/place", { as: SUPER_2, body: { items: [{ kind: "library", id: "lib_01" }], folderId: mine.id } })).status).toBe(404);

    // They are told, it is listed, and both the share and the viewing are audited.
    const note = (await json<Page<Notification>>("GET", "/api/v1/me/notifications", { as: SUPER_2 })).items.find((n) => n.kind === "explorer_shared");
    expect(note).toMatchObject({ link: `/documents/?explorer=${ADMIN}`, actor: { id: ADMIN } });
    const listed = await json<ExplorerShareOwner[]>("GET", "/api/v1/explorer/shared-with-me", { as: SUPER_2 });
    expect(listed.map((o) => o.person.id)).toEqual([ADMIN]);
    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=100", { as: SUPER });
    expect(log.items.map((e) => e.action)).toEqual(expect.arrayContaining(["document.explorer_shared", "document.explorer_viewed"]));

    // Stopping the share takes the view away.
    await json("PUT", "/api/v1/explorer/shares", { as: ADMIN, body: { userIds: [] } });
    expect((await call("GET", `/api/v1/explorer?owner=${ADMIN}`, { as: SUPER_2 })).status).toBe(404);
    expect(await json<ExplorerShareOwner[]>("GET", "/api/v1/explorer/shared-with-me", { as: SUPER_2 })).toEqual([]);
  });

  it("lets a Member share with anyone, and shows what the viewer cannot open as locked, without its title", async () => {
    const candidates = (await json<ExplorerShares>("GET", "/api/v1/explorer/shares", { as: MEMBER })).candidates.map((p) => p.id);
    expect(candidates).toEqual(expect.arrayContaining([MEMBER_2, ADMIN, SUPER]));
    expect(candidates).not.toContain(MEMBER);
    // An Admin's candidates are Admins and Superadmins only.
    const adminCandidates = (await json<ExplorerShares>("GET", "/api/v1/explorer/shares", { as: ADMIN })).candidates.map((p) => p.id);
    expect(adminCandidates).toContain(SUPER);
    expect(adminCandidates).not.toContain(MEMBER);

    await json("PUT", "/api/v1/explorer/shares", { as: MEMBER, body: { userIds: [MEMBER_2, ADMIN] } });
    // Another Member sees the folders, but every document is locked: they could not open Misbah's letters themselves.
    const asMember = await view(MEMBER_2, `?owner=${MEMBER}`);
    expect(asMember.readOnly).toBe(true);
    expect(asMember.files.length).toBeGreaterThan(0);
    expect(asMember.files.every((f) => f.locked && f.item === null)).toBe(true);
    expect(JSON.stringify(asMember)).not.toMatch(/salary|certificate|payslip/i);
    // An Admin can open them, as they can in the Hub.
    const asAdmin = await view(ADMIN, `?owner=${MEMBER}`);
    expect(asAdmin.files.every((f) => !f.locked && f.item?.title)).toBe(true);
  });

  it("stops at once when the viewer is no longer at the owner's level", async () => {
    await json("PUT", "/api/v1/explorer/shares", { as: SUPER, body: { userIds: [SUPER_2] } });
    expect((await view(SUPER_2, `?owner=${SUPER}`)).readOnly).toBe(true);
    // A share that an owner made while ranks differed (a demotion later) is not honoured: simulate with a stored row.
    const { db } = await import("./helpers");
    const { schema } = await import("@big-brain/db");
    await db().insert(schema.explorerShares).values({ ownerId: SUPER, viewerId: ADMIN, createdAt: Date.now() });
    expect((await call("GET", `/api/v1/explorer?owner=${SUPER}`, { as: ADMIN })).status).toBe(404);
    expect((await json<ExplorerShareOwner[]>("GET", "/api/v1/explorer/shared-with-me", { as: ADMIN })).some((o) => o.person.id === SUPER)).toBe(false);
  });
});
