import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { httpProjectNotes } from "./project-notes";
import { notePreview } from "./project-notes-text";
import { resetMockProjects } from "./projects";

// Scriptor: Lead usr_farhan (Admin), usr_misbah, usr_imran, usr_karim (Members), usr_rafi (Admin).
// Seeded: "plan" by Farhan (pinned, view only), "login" by Misbah (editable by others).
const api = createApiClient({ mode: "mock" });
const notes = api.projects.notes;
const P = "prj_scriptor";
const PLAN = "note_prj_scriptor_plan";
const LOGIN = "note_prj_scriptor_login";
const as = (viewerId: string) => setMockSettings({ viewerId });

beforeEach(() => {
  resetMockProjects();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

describe("project notes mock: list and read", () => {
  it("seeds two notes, pinned first, with a preview and no body", async () => {
    const list = await notes.list(P);
    expect(list.map((n) => n.id)).toEqual([PLAN, LOGIN]);
    expect(list[0]!.pinned).toBe(true);
    expect(list[0]!.preview.length).toBeLessThanOrEqual(160);
    expect(list[0]!.preview).not.toMatch(/[#*|`]/);
    expect("body" in list[0]!).toBe(false);
  });

  it("seeds a rich note: headings, table, task list and code block", async () => {
    const note = await notes.get(P, PLAN);
    expect(note.body).toMatch(/^# /m);
    expect(note.body).toMatch(/\| --- \|/);
    expect(note.body).toMatch(/- \[x\]/);
    expect(note.body).toMatch(/```ts/);
    expect(note.version).toBe(1);
  });

  it("refuses an outsider and finds nothing for a missing note", async () => {
    as("usr_ayesha");
    await expect(notes.list(P)).rejects.toMatchObject({ code: "forbidden", status: 403 });
    as("usr_misbah");
    await expect(notes.get(P, "note_nope")).rejects.toMatchObject({ code: "not_found" });
    await expect(notes.list("prj_missing")).rejects.toMatchObject({ code: "not_found" });
  });

  it("strips Markdown marks and cuts at 160 characters", () => {
    expect(notePreview("# Title\n\n- [ ] **bold** and [a link](https://x.test)\n\n```ts\nconst a = 1;\n```")).toBe("Title bold and a link const a = 1;");
    expect(notePreview("x".repeat(500))).toHaveLength(160);
  });
});

describe("project notes mock: view only and editable by others", () => {
  it("shows flags per viewer", async () => {
    const plan = async (id: string) => {
      as(id);
      return notes.get(P, PLAN);
    };
    expect(await plan("usr_imran")).toMatchObject({ editableByOthers: false, canEdit: false, canManage: false });
    expect(await plan("usr_farhan")).toMatchObject({ canEdit: true, canManage: true });
    expect(await plan("usr_tanvir")).toMatchObject({ canEdit: true, canManage: true });
    as("usr_imran");
    expect(await notes.get(P, LOGIN)).toMatchObject({ editableByOthers: true, canEdit: true, canManage: false });
  });

  it("gives a member 403 on edit and pin of a view only note", async () => {
    as("usr_imran");
    await expect(notes.update(P, PLAN, { body: "x", expectedVersion: 1 })).rejects.toMatchObject({ code: "forbidden", status: 403 });
    await expect(notes.update(P, PLAN, { pinned: false, expectedVersion: 1 })).rejects.toMatchObject({ code: "forbidden" });
    await expect(notes.remove(P, PLAN)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets a member edit and pin an editable note, but not delete it or change sharing", async () => {
    as("usr_imran");
    const edited = await notes.update(P, LOGIN, { body: "New text", expectedVersion: 1 });
    expect(edited).toMatchObject({ version: 2, body: "New text", updatedBy: { id: "usr_imran" } });
    const pinned = await notes.update(P, LOGIN, { pinned: true, expectedVersion: 2 });
    expect(pinned.pinned).toBe(true);
    await expect(notes.update(P, LOGIN, { editableByOthers: false, expectedVersion: 2 })).rejects.toMatchObject({ code: "forbidden" });
    await expect(notes.remove(P, LOGIN)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets the author or an Admin change sharing; sharing and pinning alone do not bump the version", async () => {
    as("usr_farhan");
    const shared = await notes.update(P, PLAN, { editableByOthers: true, pinned: false, expectedVersion: 1 });
    expect(shared).toMatchObject({ editableByOthers: true, pinned: false, version: 1 });
    expect(await notes.history(P, PLAN)).toHaveLength(1);
    as("usr_imran");
    expect((await notes.update(P, PLAN, { body: "Open now", expectedVersion: 1 })).version).toBe(2);
    as("usr_rafi");
    await expect(notes.update(P, PLAN, { editableByOthers: false, expectedVersion: 2 })).resolves.toMatchObject({ editableByOthers: false });
  });

  it("creates a note view only by default and lets the author set it open", async () => {
    const a = await notes.create(P, { title: "Mine", body: "text" });
    expect(a).toMatchObject({ editableByOthers: false, canManage: true, version: 1, author: { id: "usr_misbah" } });
    const b = await notes.create(P, { title: "Open", body: "text", editableByOthers: true, pinned: true });
    expect(b).toMatchObject({ editableByOthers: true, pinned: true });
    expect((await notes.list(P)).map((n) => n.id).slice(0, 3)).toContain(b.id);
  });
});

describe("project notes mock: versions and conflict", () => {
  it("bumps the version, writes history with kind, and refuses a stale edit", async () => {
    const edited = await notes.update(P, LOGIN, { title: "Staging login v2", expectedVersion: 1 });
    expect(edited.version).toBe(2);
    await expect(notes.update(P, LOGIN, { body: "late", expectedVersion: 1 })).rejects.toMatchObject({
      code: "conflict",
      status: 409,
      message: "This note changed since you opened it. Reload to see it.",
    });
    const history = await notes.history(P, LOGIN);
    expect(history.map((v) => [v.version, v.kind])).toEqual([[2, "edited"], [1, "created"]]);
    expect(history[1]!.title).toBe("Staging login");
    expect(history[0]!.editedBy.id).toBe("usr_misbah");
  });

  it("lets anyone who can read the note see its history", async () => {
    as("usr_imran");
    await expect(notes.history(P, PLAN)).resolves.toHaveLength(1);
  });

  it("restores an older version as a new version of kind restored, needing canEdit", async () => {
    await notes.update(P, LOGIN, { body: "changed", expectedVersion: 1 });
    const restored = await notes.restoreVersion(P, LOGIN, { version: 1, expectedVersion: 2 });
    expect(restored).toMatchObject({ version: 3, title: "Staging login" });
    expect(restored.body).toContain("QA account");
    expect((await notes.history(P, LOGIN))[0]).toMatchObject({ version: 3, kind: "restored" });
    await expect(notes.restoreVersion(P, LOGIN, { version: 1, expectedVersion: 2 })).rejects.toMatchObject({ code: "conflict" });
    await expect(notes.restoreVersion(P, LOGIN, { version: 9, expectedVersion: 3 })).rejects.toMatchObject({ code: "not_found" });
    as("usr_imran");
    await expect(notes.restoreVersion(P, PLAN, { version: 1, expectedVersion: 1 })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("validates with the shared schemas", async () => {
    await expect(notes.create(P, { title: "  ", body: "x" })).rejects.toMatchObject({ code: "invalid_input", details: { field: "title" } });
    await expect(notes.create(P, { title: "t", body: "x".repeat(100_001) })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(notes.update(P, LOGIN, { expectedVersion: 1 })).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("project notes mock: autosave history merge", () => {
  let t = 0;
  const at = (ms: number) => vi.setSystemTime((t += ms));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    t = Date.now();
  });
  afterEach(() => vi.useRealTimers());
  const fresh = () => notes.create(P, { title: "Fresh", body: "start", editableByOthers: true }).then((n) => n.id);
  const rowsOf = async (id: string) => (await notes.history(P, id)).map((v) => [v.version, v.kind, v.body]);

  it("folds two autosaves by the same person into one row with the latest text and version", async () => {
    const id = await fresh();
    at(1000);
    await notes.update(P, id, { body: "one", expectedVersion: 1, autosave: true });
    at(2000);
    const last = await notes.update(P, id, { body: "two", expectedVersion: 2, autosave: true });
    expect(last.version).toBe(3);
    const h = await notes.history(P, id);
    expect(h.map((v) => [v.version, v.kind, v.body])).toEqual([[3, "created", "two"]]);
    expect(h[0]!.editedAt).toBe(new Date(t).toISOString());
  });

  it("keeps the kind of an edited row it merges into", async () => {
    const id = await fresh();
    at(11 * 60_000);
    await notes.update(P, id, { body: "one", expectedVersion: 1 });
    at(1000);
    await notes.update(P, id, { body: "two", expectedVersion: 2, autosave: true });
    expect((await rowsOf(id)).map((r) => r.slice(0, 2))).toEqual([[3, "edited"], [1, "created"]]);
  });

  it("starts a new row for a different person, after 10 minutes, and without autosave", async () => {
    const id = await fresh();
    as("usr_imran");
    at(1000);
    await notes.update(P, id, { body: "imran", expectedVersion: 1, autosave: true });
    as("usr_misbah");
    at(1000);
    await notes.update(P, id, { body: "misbah", expectedVersion: 2, autosave: true });
    at(10 * 60_000);
    await notes.update(P, id, { body: "later", expectedVersion: 3, autosave: true });
    at(1000);
    await notes.update(P, id, { body: "plain", expectedVersion: 4 });
    expect((await rowsOf(id)).map((r) => [r[0], r[2]])).toEqual([[5, "plain"], [4, "later"], [3, "misbah"], [2, "imran"], [1, "start"]]);
  });

  it("never merges a restore, and a stale expectedVersion still 409s and changes nothing", async () => {
    const id = await fresh();
    at(1000);
    await notes.update(P, id, { body: "one", expectedVersion: 1, autosave: true });
    await expect(notes.update(P, id, { body: "stale", expectedVersion: 1, autosave: true })).rejects.toMatchObject({ code: "conflict" });
    expect((await notes.get(P, id)).body).toBe("one");
    expect(await rowsOf(id)).toEqual([[2, "created", "one"]]);
    at(11 * 60_000);
    await notes.update(P, id, { body: "two", expectedVersion: 2 });
    at(1000);
    await notes.restoreVersion(P, id, { version: 2, expectedVersion: 3 });
    expect((await rowsOf(id)).map((r) => r.slice(0, 2))).toEqual([[4, "restored"], [3, "edited"], [2, "created"]]);
  });

  it("writes no history for pin-only changes", async () => {
    const id = await fresh();
    await notes.update(P, id, { pinned: true, expectedVersion: 1, autosave: true });
    expect(await notes.history(P, id)).toHaveLength(1);
  });
});

describe("project notes mock: delete, restore, archived", () => {
  it("soft deletes for the author, hides it, and restores it", async () => {
    await notes.remove(P, LOGIN);
    expect((await notes.list(P)).map((n) => n.id)).toEqual([PLAN]);
    await expect(notes.get(P, LOGIN)).rejects.toMatchObject({ code: "not_found" });
    const back = await notes.restore(P, LOGIN);
    expect(back.id).toBe(LOGIN);
    expect(await notes.list(P)).toHaveLength(2);
  });

  it("lets an Admin delete any note", async () => {
    as("usr_rafi");
    await notes.remove(P, LOGIN);
    expect(await notes.list(P)).toHaveLength(1);
  });

  it("orders pinned first, then newest edited", async () => {
    await notes.update(P, LOGIN, { body: "fresh", expectedVersion: 1 });
    as("usr_farhan");
    await notes.update(P, PLAN, { pinned: false, expectedVersion: 1 });
    expect((await notes.list(P)).map((n) => n.id)).toEqual([LOGIN, PLAN]);
  });

  it("blocks writes on an archived project but still reads", async () => {
    as("usr_karim");
    const list = await notes.list("prj_website");
    expect(list.every((n) => !n.canEdit && !n.canManage)).toBe(true);
    await expect(notes.create("prj_website", { title: "t", body: "b" })).rejects.toMatchObject({ code: "conflict" });
    await expect(notes.update("prj_website", list[0]!.id, { body: "x", expectedVersion: 1 })).rejects.toMatchObject({ code: "conflict" });
    await expect(notes.remove("prj_website", list[0]!.id)).rejects.toMatchObject({ code: "conflict" });
  });

  it("keeps notes per project and resets with resetMockProjects", async () => {
    await notes.create(P, { title: "Extra", body: "b" });
    expect(await notes.list(P)).toHaveLength(3);
    as("usr_misbah");
    expect((await notes.list("prj_ledger")).map((n) => n.id)).toEqual(["note_prj_ledger_plan", "note_prj_ledger_login"]);
    resetMockProjects();
    expect(await notes.list(P)).toHaveLength(2);
  });
});

describe("project notes http", () => {
  it("calls the documented routes", async () => {
    const seen: string[] = [];
    const http = {
      baseUrl: "",
      get: async (p: string) => (seen.push(`GET ${p}`), p.endsWith("/notes") || p.endsWith("/history") ? { items: [] } : {}),
      post: async (p: string) => (seen.push(`POST ${p}`), {}),
      put: async () => ({}),
      patch: async (p: string) => (seen.push(`PATCH ${p}`), {}),
      delete: async (p: string) => (seen.push(`DELETE ${p}`), undefined),
      putBlob: async () => undefined,
    };
    const n = httpProjectNotes(http as never);
    expect(await n.list("p 1")).toEqual([]);
    await n.get("p", "n");
    await n.create("p", { title: "t", body: "b" });
    await n.update("p", "n", { body: "b", expectedVersion: 1 });
    await n.remove("p", "n");
    await n.restore("p", "n");
    expect(await n.history("p", "n")).toEqual([]);
    await n.restoreVersion("p", "n", { version: 1, expectedVersion: 2 });
    expect(seen).toEqual([
      "GET /v1/projects/p%201/notes",
      "GET /v1/projects/p/notes/n",
      "POST /v1/projects/p/notes",
      "PATCH /v1/projects/p/notes/n",
      "DELETE /v1/projects/p/notes/n",
      "POST /v1/projects/p/notes/n/restore",
      "GET /v1/projects/p/notes/n/history",
      "POST /v1/projects/p/notes/n/restore-version",
    ]);
  });
});
