import { schema } from "@big-brain/db";
import type { ProjectNote, ProjectNoteSummary, ProjectNoteVersion } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clock } from "../src/modules/finance/rules";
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

describe("project notes: autosave history merge", () => {
  const real = clock.now;
  let t = Date.now();
  const at = (ms: number) => void (t += ms);
  const hist = (id: string) => json<ProjectNoteVersion[]>("GET", `${P}/${id}/history`, { as: "usr_misbah" });
  const save = (as: string, id: string, body: Record<string, unknown>) => json<ProjectNote>("PATCH", `${P}/${id}`, { as, body });
  beforeEach(() => {
    t = Date.now();
    clock.now = () => t;
  });
  afterEach(() => {
    clock.now = real;
  });

  it("folds two autosaves by the same person into one row with the latest text and version", async () => {
    const n = await create("usr_misbah");
    at(1000);
    await save("usr_misbah", n.id, { body: "one", expectedVersion: 1, autosave: true });
    at(2000);
    const last = await save("usr_misbah", n.id, { body: "two", expectedVersion: 2, autosave: true });
    expect(last.version).toBe(3);
    const h = await hist(n.id);
    expect(h.map((r) => [r.version, r.kind, r.body])).toEqual([[3, "created", "two"]]);
    expect(Date.parse(h[0]!.editedAt)).toBe(t);
  });

  it("writes an activity entry only for the save that starts a history row", async () => {
    const n = await create("usr_misbah", { title: "Activity probe" });
    const count = async () =>
      (await db().select().from(schema.cardHistory).where(eq(schema.cardHistory.summary, 'edited the note "Activity probe"')).all()).length;
    at(1000);
    await save("usr_misbah", n.id, { body: "one", expectedVersion: 1, autosave: true });
    expect(await count()).toBe(0);
    at(11 * 60_000);
    await save("usr_misbah", n.id, { body: "two", expectedVersion: 2, autosave: true });
    expect(await count()).toBe(1);
    at(1000);
    await save("usr_misbah", n.id, { body: "three", expectedVersion: 3, autosave: true });
    expect(await count()).toBe(1);
  });

  it("lets exactly one of two concurrent saves from the same base version win, merged or not", async () => {
    for (const merge of [true, false]) {
      const n = await create("usr_misbah");
      if (merge) at(1000);
      const [a, b] = await Promise.all([
        patch("usr_misbah", n.id, { body: "A", expectedVersion: 1, autosave: merge }),
        patch("usr_misbah", n.id, { body: "B", expectedVersion: 1, autosave: merge }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const now = await get("usr_misbah", n.id);
      expect(now.version).toBe(2);
      expect((await hist(n.id)).length).toBe(merge ? 1 : 2);
    }
  });

  it("keeps the kind of an edited row it merges into", async () => {
    const n = await create("usr_misbah");
    at(11 * 60_000);
    await save("usr_misbah", n.id, { body: "one", expectedVersion: 1 });
    at(1000);
    await save("usr_misbah", n.id, { body: "two", expectedVersion: 2, autosave: true });
    expect((await hist(n.id)).map((r) => [r.version, r.kind, r.body])).toEqual([[3, "edited", "two"], [1, "created", n.body]]);
  });

  it("starts a new row for a different person, after 10 minutes, and without autosave", async () => {
    const n = await create("usr_misbah", { editableByOthers: true });
    at(1000);
    await save("usr_karim", n.id, { body: "karim", expectedVersion: 1, autosave: true });
    expect((await hist(n.id)).map((r) => [r.version, r.editedBy.id])).toEqual([[2, "usr_karim"], [1, "usr_misbah"]]);
    at(1000);
    await save("usr_misbah", n.id, { body: "misbah", expectedVersion: 2, autosave: true });
    at(10 * 60_000);
    await save("usr_misbah", n.id, { body: "later", expectedVersion: 3, autosave: true });
    at(1000);
    await save("usr_misbah", n.id, { body: "plain", expectedVersion: 4 });
    expect((await hist(n.id)).map((r) => [r.version, r.body])).toEqual([[5, "plain"], [4, "later"], [3, "misbah"], [2, "karim"], [1, n.body]]);
  });

  it("never merges a restore-version and a stale expectedVersion still 409s and changes nothing", async () => {
    const n = await create("usr_misbah");
    at(1000);
    await save("usr_misbah", n.id, { body: "one", expectedVersion: 1, autosave: true });
    const stale = await patch("usr_misbah", n.id, { body: "stale", expectedVersion: 1, autosave: true });
    expect(stale.status).toBe(409);
    expect(await get("usr_misbah", n.id)).toMatchObject({ body: "one", version: 2 });
    expect((await hist(n.id)).map((r) => [r.version, r.body])).toEqual([[2, "one"]]);
    at(11 * 60_000);
    await save("usr_misbah", n.id, { body: "two", expectedVersion: 2 });
    at(1000);
    // Restoring always writes its own row, even right after the same person's save.
    const back = await json<ProjectNote>("POST", `${P}/${n.id}/restore-version`, { as: "usr_misbah", body: { version: 2, expectedVersion: 3 } });
    expect(back).toMatchObject({ version: 4, body: "one" });
    expect((await hist(n.id)).map((r) => [r.version, r.kind])).toEqual([[4, "restored"], [3, "edited"], [2, "created"]]);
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

describe("project notes: locked notes", () => {
  it("shows a locked note only to its author and the people chosen, Admins and Superadmins included", async () => {
    const n = await create("usr_misbah", { title: "Salary talk", visibleTo: ["usr_karim"] });
    expect(n).toMatchObject({ locked: true, visibleTo: ["usr_karim"] });
    expect((await get("usr_karim", n.id)).locked).toBe(true);
    expect((await get("usr_karim", n.id)).visibleTo).toEqual([]);
    // Not chosen: not found, and not in the list.
    for (const as of ["usr_farhan", "usr_tanvir"]) {
      expect((await call("GET", `${P}/${n.id}`, { as })).status).toBe(404);
      expect((await call("GET", `${P}/${n.id}/history`, { as })).status).toBe(404);
      expect((await patch(as, n.id, { body: "sneaky", expectedVersion: 1 })).status).toBe(404);
      expect((await call("DELETE", `${P}/${n.id}`, { as })).status).toBe(404);
      const list = await json<ProjectNoteSummary[]>("GET", P, { as });
      expect(list.some((x) => x.id === n.id)).toBe(false);
    }
    const mine = await json<ProjectNoteSummary[]>("GET", P, { as: "usr_misbah" });
    expect(mine.some((x) => x.id === n.id)).toBe(true);
  });

  it("lets only the author lock, change and unlock, and only to members of the project", async () => {
    const n = await create("usr_misbah", { title: "Draft" });
    expect((await patch("usr_karim", n.id, { visibleTo: ["usr_karim"], expectedVersion: 1 })).status).toBe(403);
    expect((await patch("usr_misbah", n.id, { visibleTo: ["usr_nadia"], expectedVersion: 1 })).status).toBe(400);
    expect((await patch("usr_misbah", n.id, { visibleTo: [], expectedVersion: 1 })).status).toBe(400);
    const locked = await json<ProjectNote>("PATCH", `${P}/${n.id}`, { as: "usr_misbah", body: { visibleTo: ["usr_karim"], expectedVersion: 1 } });
    expect(locked).toMatchObject({ locked: true, version: 1 });
    expect((await call("GET", `${P}/${n.id}`, { as: "usr_farhan" })).status).toBe(404);
    const open = await json<ProjectNote>("PATCH", `${P}/${n.id}`, { as: "usr_misbah", body: { visibleTo: null, expectedVersion: 1 } });
    expect(open).toMatchObject({ locked: false, visibleTo: [] });
    expect((await call("GET", `${P}/${n.id}`, { as: "usr_farhan" })).status).toBe(200);
  });
});
