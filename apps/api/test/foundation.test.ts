import { describe, expect, it } from "vitest";
import { call, seedPeople } from "./helpers";
import { hashPassword, verifyPassword } from "../src/lib/password";
import { totpNow, verifyTotp } from "../src/lib/totp";
import { newId } from "../src/lib/ids";

describe("foundation", () => {
  it("answers unknown API routes in the shared error format", async () => {
    const res = await call("GET", "/api/v1/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "not_found" } });
  });

  it("refuses state-changing requests from another origin", async () => {
    const res = await call("POST", "/api/v1/files/upload-url", { headers: { origin: "https://evil.example" }, body: {} });
    expect(res.status).toBe(403);
  });

  it("requires a session for files", async () => {
    await seedPeople();
    const res = await call("POST", "/api/v1/files/upload-url", { body: { fileName: "a.txt", size: 3, ownerModule: "card" } });
    expect(res.status).toBe(401);
  });

  it("issues an upload URL to a signed-in person", async () => {
    await seedPeople();
    const res = await call("POST", "/api/v1/files/upload-url", { as: "usr_misbah", body: { fileName: "a.txt", contentType: "text/plain", size: 3, ownerModule: "card" } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { fileId: string; uploadUrl: string };
    const put = await call("PUT", new URL(body.uploadUrl).pathname + new URL(body.uploadUrl).search, { headers: { "content-type": "text/plain" }, body: "abc" });
    expect(put.status).toBe(200);
  });

  it("hashes and verifies passwords with a pepper", async () => {
    const hash = await hashPassword("correct-horse-battery", "pepper", 1000);
    expect(await verifyPassword("correct-horse-battery", hash, "pepper")).toBe(true);
    expect(await verifyPassword("correct-horse-battery", hash, "other")).toBe(false);
  });

  it("verifies TOTP codes", async () => {
    const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    expect(await verifyTotp(secret, await totpNow(secret))).toBe(true);
    expect(await verifyTotp(secret, "000000", 0)).toBe(false);
  });

  it("makes time-sortable ids", () => {
    expect(newId("usr", 1000) < newId("usr", 2000)).toBe(true);
  });
});
