import type { ProjectNote, ProjectNoteSummary, StoredFile } from "@big-brain/types";
import { SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, json, seedModule, seedPeople } from "./helpers";

const P = "/api/v1/projects/prj_scriptor/notes";
// Scriptor: usr_misbah and usr_karim are Members, usr_farhan is an Admin, usr_tanvir a Superadmin, usr_nadia is outside.

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
});

async function upload(as: string): Promise<string> {
  const up = await json<{ fileId: string; uploadUrl: string }>("POST", "/api/v1/files/upload-url", { as, body: { fileName: "shot.png", contentType: "image/png", size: 4, ownerModule: "note" } });
  const target = new URL(up.uploadUrl);
  const put = await SELF.fetch(`https://brain.test${target.pathname}${target.search}`, { method: "PUT", headers: { "content-type": "image/png" }, body: "data" });
  expect(put.status).toBe(200);
  return up.fileId;
}
const image = (id: string) => `![shot](bb-file:${id})`;
const create = (as: string, body: Record<string, unknown>) => json<ProjectNote>("POST", P, { as, status: 201, body: { title: "Plan", ...body } });
const patch = (as: string, id: string, body: Record<string, unknown>) => call("PATCH", `${P}/${id}`, { as, body });
const opens = async (as: string, id: string) => (await call("GET", `/api/v1/files/${id}/url`, { as })).status;

describe("pictures in notes", () => {
  it("shows a saved note's picture to the project and to nobody else", async () => {
    const id = await upload("usr_misbah");
    expect(await opens("usr_misbah", id)).toBe(200);
    expect(await opens("usr_karim", id)).toBe(404); // Not in a saved note yet.
    expect(await opens("usr_tanvir", id)).toBe(404);
    const note = await create("usr_misbah", { body: `Look\n\n${image(id)}` });
    const list = await json<ProjectNoteSummary[]>("GET", P, { as: "usr_karim" });
    expect(list.find((n) => n.id === note.id)?.preview).toBe("Look");
    for (const as of ["usr_misbah", "usr_karim", "usr_farhan", "usr_tanvir"]) expect(await opens(as, id)).toBe(200);
    expect(await opens("usr_nadia", id)).toBe(404);
    expect((await call("GET", `/api/v1/files/${id}/url`)).status).toBe(401);
  });

  it("follows a locked note: only its author and the chosen people, not Admins or Superadmins, nor the export", async () => {
    const id = await upload("usr_misbah");
    const note = await create("usr_misbah", { body: image(id), visibleTo: ["usr_karim"] });
    expect(await opens("usr_karim", id)).toBe(200);
    expect(await opens("usr_farhan", id)).toBe(404);
    expect(await opens("usr_tanvir", id)).toBe(404);
    const listed = async () => (await json<StoredFile[]>("GET", "/api/v1/storage/files", { as: "usr_tanvir" })).some((f) => f.id === id);
    const exported = async () => (await call("GET", `/api/v1/storage/files/${id}/url`, { as: "usr_tanvir" })).status;
    expect([await listed(), await exported()]).toEqual([false, 404]);
    expect((await patch("usr_misbah", note.id, { visibleTo: null, expectedVersion: 1 })).status).toBe(200);
    expect(await opens("usr_farhan", id)).toBe(200);
    expect([await listed(), await exported()]).toEqual([true, 200]);
  });

  it("does not open someone else's picture by naming it in another note", async () => {
    const id = await upload("usr_misbah");
    const note = await create("usr_misbah", { body: image(id), visibleTo: ["usr_karim"] });
    await create("usr_karim", { body: image(id) });
    await create("usr_farhan", { body: image(id) });
    expect(await opens("usr_farhan", id)).toBe(404);
    expect(await opens("usr_tanvir", id)).toBe(404);
    expect((await call("DELETE", `${P}/${note.id}`, { as: "usr_misbah" })).status).toBe(204);
    expect(await opens("usr_karim", id)).toBe(404);
  });

  it("ties a picture added in an edit or an autosave, and keeps it for older versions", async () => {
    const id = await upload("usr_karim");
    const note = await create("usr_misbah", { body: "text", editableByOthers: true });
    expect((await patch("usr_karim", note.id, { body: `text\n\n${image(id)}`, autosave: true, expectedVersion: 1 })).status).toBe(200);
    expect(await opens("usr_misbah", id)).toBe(200);
    expect((await patch("usr_karim", note.id, { body: `more\n\n${image(id)}`, autosave: true, expectedVersion: 2 })).status).toBe(200);
    expect((await patch("usr_misbah", note.id, { body: "gone", expectedVersion: 3 })).status).toBe(200);
    expect(await opens("usr_misbah", id)).toBe(200);
  });

  it("takes pictures only, up to 10 MB", async () => {
    const ask = (contentType: string, size: number) => call("POST", "/api/v1/files/upload-url", { as: "usr_misbah", body: { fileName: "x", contentType, size, ownerModule: "note" } });
    expect((await ask("image/svg+xml", 10)).status).toBe(400);
    expect((await ask("application/pdf", 10)).status).toBe(400);
    expect((await ask("image/png", 11 * 1024 * 1024)).status).toBe(400);
  });
});
