import { schema } from "@big-brain/db";
import type { ProjectNote, ProjectNoteSummary, ProjectNoteVersion } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const P = "/api/v1/projects/prj_scriptor/notes";
// Scriptor: usr_misbah and usr_karim are Members, usr_farhan is an Admin (lead), usr_tanvir a Superadmin (not a member),
// usr_nadia is a Member outside the project. prj_website is archived.

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
});

const create = (as: string, body: Record<string, unknown> = {}, path = P) =>
  json<ProjectNote>("POST", path, { as, status: 201, body: { title: "Plan", body: "# Heading\n\nSome **bold** text", ...body } });
const get = (as: string, id: string) => json<ProjectNote>("GET", `${P}/${id}`, { as });
const patch = (as: string, id: string, body: Record<string, unknown>) => call("PATCH", `${P}/${id}`, { as, body });
const audits = async (action: string) => db().select().from(schema.auditLog).where(eq(schema.auditLog.action, action)).all();

describe("project notes: access", () => {
  it("lets a Member in the project read and create, and shows the author", async () => {
    const n = await create("usr_misbah");
    expect(n).toMatchObject({ version: 1, pinned: false, editableByOthers: false, canEdit: true, canManage: true });
    expect(n.author.id).toBe("usr_misbah");
    const seen = await get("usr_karim", n.id);
    expect(seen).toMatchObject({ canEdit: false, canManage: false, body: n.body });
  });

  it("refuses a Member outside the project and unknown projects", async () => {
    const n = await create("usr_misbah");
    expect((await call("GET", P, { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", `${P}/${n.id}`, { as: "usr_nadia" })).status).toBe(403);
    expect((await call("POST", P, { as: "usr_nadia", body: { title: "x", body: "y" } })).status).toBe(403);
    expect((await call("GET", `${P}/${n.id}/history`, { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", P)).status).toBe(401);
    expect((await call("GET", "/api/v1/projects/prj_nope/notes", { as: "usr_farhan" })).status).toBe(404);
  });

  it("lets Admins and Superadmins read, edit and delete any note, members or not", async () => {
    const n = await create("usr_misbah");
    expect((await get("usr_tanvir", n.id)).canManage).toBe(true);
    expect((await patch("usr_farhan", n.id, { body: "by admin", expectedVersion: 1 })).status).toBe(200);
    expect((await patch("usr_tanvir", n.id, { body: "by super", expectedVersion: 2 })).status).toBe(200);
    expect((await call("DELETE", `${P}/${n.id}`, { as: "usr_tanvir" })).status).toBe(204);
  });
});

describe("project notes: editing rights", () => {
  it("keeps a note view only for other members until the author allows editing", async () => {
    const n = await create("usr_misbah");
    expect((await patch("usr_karim", n.id, { body: "mine now", expectedVersion: 1 })).status).toBe(403);
    expect((await patch("usr_karim", n.id, { pinned: true, expectedVersion: 1 })).status).toBe(403);
    expect((await get("usr_misbah", n.id)).body).toBe(n.body);

    const flipped = await json<ProjectNote>("PATCH", `${P}/${n.id}`, { as: "usr_misbah", body: { editableByOthers: true, expectedVersion: 1 } });
    expect(flipped).toMatchObject({ editableByOthers: true, version: 1 });
    expect((await get("usr_karim", n.id)).canEdit).toBe(true);
    const edited = await json<ProjectNote>("PATCH", `${P}/${n.id}`, { as: "usr_karim", body: { body: "karim edit", expectedVersion: 1 } });
    expect(edited).toMatchObject({ body: "karim edit", version: 2 });
    expect(edited.updatedBy.id).toBe("usr_karim");
    expect(edited.author.id).toBe("usr_misbah");
  });

  it("stops a non-owner from changing the setting, deleting or restoring deleted notes", async () => {
    const n = await create("usr_misbah", { editableByOthers: true });
    expect((await patch("usr_karim", n.id, { editableByOthers: false, expectedVersion: 1 })).status).toBe(403);
    expect((await call("DELETE", `${P}/${n.id}`, { as: "usr_karim" })).status).toBe(403);
    expect((await call("DELETE", `${P}/${n.id}`, { as: "usr_misbah" })).status).toBe(204);
    expect((await call("POST", `${P}/${n.id}/restore`, { as: "usr_karim" })).status).toBe(403);
  });

  it("refuses a stale expectedVersion with 409 and changes nothing", async () => {
    const n = await create("usr_misbah");
    await json("PATCH", `${P}/${n.id}`, { as: "usr_misbah", body: { body: "v2", expectedVersion: 1 } });
    const res = await patch("usr_misbah", n.id, { body: "stale", expectedVersion: 1 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "conflict", message: "This note changed since you opened it. Reload to see it." } });
    expect(await get("usr_misbah", n.id)).toMatchObject({ body: "v2", version: 2 });
    expect((await json<ProjectNoteVersion[]>("GET", `${P}/${n.id}/history`, { as: "usr_misbah" })).length).toBe(2);
  });

  it("rejects oversize bodies, empty titles and empty patches", async () => {
    expect((await call("POST", P, { as: "usr_misbah", body: { title: "Big", body: "x".repeat(100_001) } })).status).toBe(400);
    expect((await call("POST", P, { as: "usr_misbah", body: { title: " ", body: "x" } })).status).toBe(400);
    const n = await create("usr_misbah");
    expect((await patch("usr_misbah", n.id, { expectedVersion: 1 })).status).toBe(400);
    expect((await create("usr_misbah", { body: "x".repeat(100_000) })).version).toBe(1);
  });

  it("pin and sharing changes do not bump the version or history; a non-author's change is audited", async () => {
    const n = await create("usr_misbah");
    const pinned = await json<ProjectNote>("PATCH", `${P}/${n.id}`, { as: "usr_misbah", body: { pinned: true, expectedVersion: 1 } });
    expect(pinned).toMatchObject({ pinned: true, version: 1 });
    expect((await json<ProjectNoteVersion[]>("GET", `${P}/${n.id}/history`, { as: "usr_misbah" })).length).toBe(1);
    const before = (await audits("project.note_changed")).length;
    await json("PATCH", `${P}/${n.id}`, { as: "usr_farhan", body: { editableByOthers: true, expectedVersion: 1 } });
    expect((await audits("project.note_changed")).length).toBe(before + 1);
  });
});

describe("project notes: list, delete, history", () => {
  it("lists pinned first then newest edit, with previews and no body, and leaves out deleted notes", async () => {
    const a = await create("usr_misbah", { title: "A list note", body: "## Title line\n- [ ] **task** [link](https://x.test)\n\n\n`code`" });
    const b = await create("usr_misbah", { title: "B list note", body: "second" });
    const c = await create("usr_misbah", { title: "C list note", body: "third", pinned: true });
    const gone = await create("usr_misbah", { title: "D list note" });
    await call("DELETE", `${P}/${gone.id}`, { as: "usr_misbah" });
    await json("PATCH", `${P}/${a.id}`, { as: "usr_misbah", body: { body: a.body + " more", expectedVersion: 1 } });
    const list = await json<ProjectNoteSummary[]>("GET", P, { as: "usr_karim" });
    const mine = list.filter((n) => [a.id, b.id, c.id, gone.id].includes(n.id));
    expect(mine.map((n) => n.id)).not.toContain(gone.id);
    const order = list.map((n) => n.id);
    expect(order.indexOf(c.id)).toBeLessThan(order.indexOf(a.id));
    expect(order.indexOf(a.id)).toBeLessThan(order.indexOf(b.id));
    expect(list.findIndex((n) => !n.pinned)).toBeGreaterThanOrEqual(list.findIndex((n) => n.pinned));
    const first = mine.find((n) => n.id === a.id)!;
    expect(first.preview).toBe("Title line task link code more");
    expect(first).not.toHaveProperty("body");
    expect(first.canEdit).toBe(false);
    const long = await create("usr_misbah", { body: "word ".repeat(100) });
    expect((await json<ProjectNoteSummary[]>("GET", P, { as: "usr_misbah" })).find((n) => n.id === long.id)!.preview.length).toBeLessThanOrEqual(160);
  });

  it("soft deletes and restores, and a non-author delete writes an audit row", async () => {
    const n = await create("usr_misbah");
    const before = (await audits("project.note_deleted")).length;
    expect((await call("DELETE", `${P}/${n.id}`, { as: "usr_misbah" })).status).toBe(204);
    expect((await audits("project.note_deleted")).length).toBe(before);
    expect((await call("GET", `${P}/${n.id}`, { as: "usr_misbah" })).status).toBe(404);
    const row = await db().select().from(schema.projectNotes).where(eq(schema.projectNotes.id, n.id)).get();
    expect(row?.deletedAt).not.toBeNull();
    expect(row?.deletedBy).toBe("usr_misbah");
    expect((await json<ProjectNote>("POST", `${P}/${n.id}/restore`, { as: "usr_misbah" })).id).toBe(n.id);
    expect((await get("usr_misbah", n.id)).title).toBe("Plan");
    expect((await call("DELETE", `${P}/${n.id}`, { as: "usr_farhan" })).status).toBe(204);
    expect((await audits("project.note_deleted")).length).toBe(before + 1);
  });

  it("keeps history with who, when and kind, readable by any member, and restores an old version as a new one", async () => {
    const n = await create("usr_misbah", { editableByOthers: true });
    await json("PATCH", `${P}/${n.id}`, { as: "usr_karim", body: { body: "second", expectedVersion: 1 } });
    await json("PATCH", `${P}/${n.id}`, { as: "usr_misbah", body: { title: "Renamed", expectedVersion: 2 } });
    const hist = await json<ProjectNoteVersion[]>("GET", `${P}/${n.id}/history`, { as: "usr_karim" });
    expect(hist.map((h) => [h.version, h.kind, h.editedBy.id])).toEqual([
      [3, "edited", "usr_misbah"],
      [2, "edited", "usr_karim"],
      [1, "created", "usr_misbah"],
    ]);
    expect(hist[2]!.body).toBe(n.body);
    expect(Number.isNaN(Date.parse(hist[0]!.editedAt))).toBe(false);

    const stale = await call("POST", `${P}/${n.id}/restore-version`, { as: "usr_karim", body: { version: 1, expectedVersion: 2 } });
    expect(stale.status).toBe(409);
    const back = await json<ProjectNote>("POST", `${P}/${n.id}/restore-version`, { as: "usr_karim", body: { version: 1, expectedVersion: 3 } });
    expect(back).toMatchObject({ version: 4, title: "Plan", body: n.body });
    const after = await json<ProjectNoteVersion[]>("GET", `${P}/${n.id}/history`, { as: "usr_misbah" });
    expect(after[0]).toMatchObject({ version: 4, kind: "restored" });
    expect((await call("POST", `${P}/${n.id}/restore-version`, { as: "usr_karim", body: { version: 99, expectedVersion: 4 } })).status).toBe(404);
  });

  it("refuses restore-version on a view only note for another member", async () => {
    const n = await create("usr_misbah");
    expect((await call("POST", `${P}/${n.id}/restore-version`, { as: "usr_karim", body: { version: 1, expectedVersion: 1 } })).status).toBe(403);
  });
});

describe("project notes: archived project", () => {
  it("lets people read but blocks every write", async () => {
    const now = Date.now();
    await db().insert(schema.projectNotes).values({
      id: "not_archived_1",
      projectId: "prj_website",
      title: "Old",
      body: "kept",
      pinned: false,
      editableByOthers: true,
      version: 1,
      createdBy: "usr_karim",
      createdAt: now,
      updatedBy: "usr_karim",
      updatedAt: now,
    });
    const W = "/api/v1/projects/prj_website/notes";
    const list = await json<ProjectNoteSummary[]>("GET", W, { as: "usr_karim" });
    expect(list[0]).toMatchObject({ canEdit: false, canManage: false });
    expect((await call("POST", W, { as: "usr_farhan", body: { title: "x", body: "y" } })).status).toBe(409);
    expect((await call("PATCH", `${W}/not_archived_1`, { as: "usr_karim", body: { body: "z", expectedVersion: 1 } })).status).toBe(409);
    expect((await call("DELETE", `${W}/not_archived_1`, { as: "usr_farhan" })).status).toBe(409);
    expect((await json<ProjectNote>("GET", `${W}/not_archived_1`, { as: "usr_farhan" })).body).toBe("kept");
  });
});
