import { SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { call, db, json, seedPeople } from "./helpers";

// Stored XSS guard: only PDFs and raster images may be shown inline (docs/17-decisions/0018).

async function store(fileName: string, contentType: string): Promise<string> {
  const created = await json<{ fileId: string; uploadUrl: string }>("POST", "/api/v1/files/upload-url", {
    as: "usr_misbah",
    body: { fileName, contentType, size: 5, ownerModule: "card" },
  });
  const put = new URL(created.uploadUrl);
  const res = await SELF.fetch(`https://brain.test${put.pathname}${put.search}`, { method: "PUT", body: "hello" });
  expect(res.status).toBe(200);
  return created.fileId;
}

/** The signed download path for a file, as the browser would get it. */
async function signedPath(fileId: string): Promise<string> {
  const { url } = await json<{ url: string }>("GET", `/api/v1/files/${fileId}/url`, { as: "usr_misbah" });
  const u = new URL(url);
  return `${u.pathname}${u.search}`;
}

describe("file blob headers", () => {
  beforeAll(seedPeople);

  it("shows a PDF inline and forces a download with dl=1", async () => {
    const path = await signedPath(await store("plan.pdf", "application/pdf"));
    const inline = await call("GET", path);
    expect(inline.status).toBe(200);
    expect(inline.headers.get("content-disposition")).toMatch(/^inline; filename="plan.pdf"; filename\*=UTF-8''plan\.pdf$/);
    expect(inline.headers.get("x-content-type-options")).toBe("nosniff");
    const download = await call("GET", `${path}&dl=1`);
    expect(download.headers.get("content-disposition")).toMatch(/^attachment; /);
    expect(download.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("shows raster images inline", async () => {
    for (const [name, type] of [["a.png", "image/png"], ["a.jpg", "image/jpeg"], ["a.webp", "image/webp"], ["a.gif", "image/gif"], ["a.avif", "image/avif"]] as const) {
      const res = await call("GET", await signedPath(await store(name, type)));
      expect(res.headers.get("content-disposition"), type).toMatch(/^inline; /);
    }
  });

  it("sends HTML, SVG, octet-stream and Office files as attachments, with nosniff", async () => {
    for (const [name, type] of [
      ["page.html", "text/html"],
      ["logo.svg", "image/svg+xml"],
      ["data.bin", "application/octet-stream"],
      ["notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ] as const) {
      const res = await call("GET", await signedPath(await store(name, type)));
      expect(res.status, type).toBe(200);
      expect(res.headers.get("content-disposition"), type).toMatch(/^attachment; /);
      expect(res.headers.get("x-content-type-options"), type).toBe("nosniff");
    }
  });

  it("never shows spoofed or parameterised HTML, SVG or XML types inline", async () => {
    for (const type of [
      "text/html; charset=utf-8",
      "TEXT/HTML",
      "Image/SVG+XML",
      "image/svg+xml; charset=utf-8",
      "application/xhtml+xml",
      "text/xml",
      "application/xml",
      "image/png, text/html",
    ]) {
      const res = await call("GET", await signedPath(await store("x.png", type)));
      expect(res.status, type).toBe(200);
      expect(res.headers.get("content-disposition"), type).toMatch(/^attachment; /);
      expect(res.headers.get("x-content-type-options"), type).toBe("nosniff");
      expect(res.headers.get("content-type"), type).not.toMatch(/;/);
    }
  });

  it("normalises an inline type and replaces a malformed one", async () => {
    const png = await call("GET", await signedPath(await store("a.png", "IMAGE/PNG; name=x")));
    expect(png.headers.get("content-disposition")).toMatch(/^inline; /);
    expect(png.headers.get("content-type")).toBe("image/png");
    const odd = await call("GET", await signedPath(await store("a.bin", "not a type")));
    expect(odd.headers.get("content-type")).toBe("application/octet-stream");
    expect(odd.headers.get("content-disposition")).toMatch(/^attachment; /);
  });

  it("gives an ASCII fallback and an encoded name, and strips quotes and control characters", async () => {
    const res = await call("GET", await signedPath(await store('re"port\\ \u00e9\u0001.pdf', "application/pdf")));
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition).toContain('filename="report _.pdf"');
    expect(disposition).toContain("filename*=UTF-8''report%20%C3%A9.pdf");
  });

  it("still refuses a bad signature", async () => {
    const path = await signedPath(await store("plan.pdf", "application/pdf"));
    expect((await call("GET", path.replace(/sig=[^&]+/, "sig=bad"))).status).toBe(404);
  });
});

describe("profile photo", () => {
  beforeAll(seedPeople);

  /** Points usr_misbah's photo at a stored file of the given type, bypassing the upload checks. */
  async function setAvatar(contentType: string): Promise<void> {
    const fileId = await store("avatar", contentType);
    await db().update(schema.users).set({ avatarFileId: fileId }).where(eq(schema.users.id, "usr_misbah"));
  }

  it("serves raster photos inline with nosniff", async () => {
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]) {
      await setAvatar(type);
      const res = await call("GET", "/api/v1/people/usr_misbah/avatar", { as: "usr_nadia" });
      expect(res.status, type).toBe(200);
      expect(res.headers.get("content-type"), type).toBe(type);
      expect(res.headers.get("x-content-type-options"), type).toBe("nosniff");
    }
  });

  it("refuses SVG, HTML and other types with 404", async () => {
    for (const type of ["image/svg+xml", "IMAGE/SVG+XML", "text/html; charset=utf-8", "application/pdf", "application/octet-stream"]) {
      await setAvatar(type);
      const res = await call("GET", "/api/v1/people/usr_misbah/avatar", { as: "usr_nadia" });
      expect(res.status, type).toBe(404);
    }
  });
});
