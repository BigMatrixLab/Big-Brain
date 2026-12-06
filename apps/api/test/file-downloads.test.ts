import { schema } from "@big-brain/db";
import type { CardDetail, MyDocuments, UploadedDocument } from "@big-brain/types";
import { SELF } from "cloudflare:test";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as documentsSeed } from "../src/modules/documents/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// `?download=1` on the file URL endpoints: the signed link answers with Content-Disposition: attachment.

const MEMBER = "usr_misbah"; // on Scriptor and Ledger Mobile
const ADMIN = "usr_farhan";
const SUPER = "usr_tanvir";
const OUTSIDER = "usr_nadia"; // a Member on neither project

const fetchLink = (url: string) => {
  const link = new URL(url);
  return SELF.fetch(`https://brain.test${link.pathname}${link.search}`);
};

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(documentsSeed);
});

describe("file downloads", () => {
  const bytes = "quarterly numbers";
  const fileName = "রিপোর্ট Q3 \"final\".txt";
  let fileId = "";

  beforeAll(async () => {
    const up = await json<{ fileId: string; uploadUrl: string }>("POST", "/api/v1/files/upload-url", {
      as: MEMBER,
      body: { fileName, contentType: "text/plain", size: bytes.length, ownerModule: "card" },
    });
    const target = new URL(up.uploadUrl);
    const put = await SELF.fetch(`https://brain.test${target.pathname}${target.search}`, { method: "PUT", headers: { "content-type": "text/plain" }, body: bytes });
    expect(put.status).toBe(200);
    await json<CardDetail>("POST", "/api/v1/cards/crd_scr45/attachments", { as: MEMBER, body: { name: fileName, sizeBytes: 1, mimeType: "text/plain", fileId: up.fileId }, status: 201 });
    fileId = up.fileId;
  });

  it("gives project members, Admins and Superadmins a save link, and outsiders nothing", async () => {
    for (const as of [MEMBER, ADMIN, SUPER]) {
      const { url } = await json<{ url: string }>("GET", `/api/v1/files/${fileId}/url?download=1`, { as });
      expect(new URL(url).searchParams.get("download")).toBe("1");
    }
    expect((await call("GET", `/api/v1/files/${fileId}/url?download=1`, { as: OUTSIDER })).status).toBe(404);
    expect((await call("GET", `/api/v1/files/${fileId}/url?download=1`)).status).toBe(401);
  });

  it("serves the file as an attachment with its real name when asked, inline otherwise", async () => {
    const { url } = await json<{ url: string }>("GET", `/api/v1/files/${fileId}/url?download=1`, { as: MEMBER });
    const saved = await fetchLink(url);
    expect(saved.status).toBe(200);
    const disposition = saved.headers.get("content-disposition") ?? "";
    expect(disposition.startsWith("attachment;")).toBe(true);
    expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent(fileName)}`);
    expect(disposition).toMatch(/filename="[\x20-\x7e]+"/);
    expect(disposition).not.toContain('\\"');
    expect(await saved.text()).toBe(bytes);

    const plain = await json<{ url: string }>("GET", `/api/v1/files/${fileId}/url`, { as: MEMBER });
    expect(new URL(plain.url).searchParams.has("download")).toBe(false);
    const shown = await fetchLink(plain.url);
    expect(shown.headers.get("content-disposition")?.startsWith("inline;")).toBe(true);
    await shown.arrayBuffer();
  });

  it("still refuses a save link with a bad signature", async () => {
    const { url } = await json<{ url: string }>("GET", `/api/v1/files/${fileId}/url?download=1`, { as: MEMBER });
    const link = new URL(url);
    link.searchParams.set("sig", "nope");
    expect((await fetchLink(link.toString())).status).toBe(404);
  });

  it("keeps the audit row when an Admin saves someone else's upload", async () => {
    const saved = await json<UploadedDocument & { uploadUrl: string }>("POST", "/api/v1/me/documents/uploads", {
      as: OUTSIDER,
      body: { title: "Passport", kind: "other", fileName: "passport.pdf", size: 1200, mimeType: "application/pdf" },
    });
    const viewed = () =>
      db()
        .select()
        .from(schema.auditLog)
        .where(and(eq(schema.auditLog.action, "document.viewed"), eq(schema.auditLog.targetId, saved.id)))
        .all();
    expect((await call("GET", `/api/v1/documents/uploads/${saved.id}/url?download=1`, { as: MEMBER })).status).toBe(404);
    const own = await json<{ url: string }>("GET", `/api/v1/documents/uploads/${saved.id}/url?download=1`, { as: OUTSIDER });
    expect(new URL(own.url).searchParams.get("download")).toBe("1");
    expect(await viewed()).toHaveLength(0);
    for (const as of [ADMIN, SUPER]) {
      const link = await json<{ url: string }>("GET", `/api/v1/documents/uploads/${saved.id}/url?download=1`, { as });
      expect(new URL(link.url).searchParams.get("download")).toBe("1");
    }
    expect(await viewed()).toHaveLength(2);
  });

  it("gives save links for organisation files and the storage export to the same people as before", async () => {
    const mine = await json<MyDocuments>("GET", "/api/v1/me/documents", { as: MEMBER });
    const file = mine.projectFiles?.[0]?.file;
    expect(file).toBeDefined();
    for (const as of [MEMBER, ADMIN, SUPER]) {
      const link = await json<{ url: string }>("GET", `/api/v1/library/files/${file?.id}/url?download=1`, { as });
      expect(new URL(link.url).searchParams.get("download")).toBe("1");
    }
    expect((await call("GET", `/api/v1/library/files/${file?.id}/url?download=1`, { as: OUTSIDER })).status).toBe(404);

    const stored = await json<{ url: string }>("GET", "/api/v1/storage/files/fil_lib_04/url?download=1", { as: SUPER });
    expect(new URL(stored.url).searchParams.get("download")).toBe("1");
    expect((await call("GET", "/api/v1/storage/files/fil_lib_04/url?download=1", { as: ADMIN })).status).toBe(403);
    expect((await call("GET", "/api/v1/storage/files/fil_lib_04/url?download=1", { as: MEMBER })).status).toBe(403);
  });
});
