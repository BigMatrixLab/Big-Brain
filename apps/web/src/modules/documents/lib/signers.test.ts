import { describe, expect, it } from "vitest";
import type { DocumentSignerOption } from "@big-brain/types";
import { chooseSigner, clearSignerEdits, lacksSignature, signatoryFor, signerLabel } from "./signers";
import { createSignatureCache, msUntilRefresh } from "./signature-cache";

const ceo: DocumentSignerOption = { userId: "u1", name: "Dr. Mohammad Moniruddin", title: "CEO", signatureFileId: "f1" };
const coo: DocumentSignerOption = { userId: "u2", name: "Tanvir Hasan", title: "COO", signatureFileId: null };

describe("signers", () => {
  it("prefers the pick, then the viewer, then the first", () => {
    expect(chooseSigner([ceo, coo], "u2", "u1")).toBe(coo);
    expect(chooseSigner([ceo, coo], null, "u2")).toBe(coo);
    expect(chooseSigner([ceo, coo], "gone", "nobody")).toBe(ceo);
    expect(chooseSigner([], null, "u1")).toBeNull();
  });
  it("maps a signer to the page signatory", () => {
    expect(signatoryFor(ceo)).toEqual({ userId: "u1", name: ceo.name, title: "CEO", signatureFileId: "f1" });
    expect(signerLabel(coo)).toBe("Tanvir Hasan, COO");
    expect(lacksSignature(coo)).toBe(true);
    expect(lacksSignature(ceo)).toBe(false);
    expect(lacksSignature(null)).toBe(false);
  });
  it("clears only the signer wording edits", () => {
    const fields = { position: "RA", "t:sign.name": "X", "t:sign.meta": "Y", "t:other": "keep" };
    expect(clearSignerEdits(fields)).toEqual({ position: "RA", "t:other": "keep" });
    const plain = { position: "RA" };
    expect(clearSignerEdits(plain)).toBe(plain);
  });
});

describe("signature cache", () => {
  it("caches per file id, shares in-flight fetches and refetches near expiry", async () => {
    let clock = 0;
    let calls = 0;
    const cache = createSignatureCache(async (id) => `https://x/${id}?n=${++calls}`, () => clock);
    const [a, b] = await Promise.all([cache.get("f1"), cache.get("f1")]);
    expect(a?.url).toBe(b?.url);
    expect(calls).toBe(1);
    clock = 200_000;
    expect((await cache.get("f1"))?.url).toContain("n=1");
    clock = 250_000; // inside the last minute
    expect(cache.peek("f1")).toBeNull();
    expect((await cache.get("f1"))?.url).toContain("n=2");
  });
  it("returns null on failure and tries again next time", async () => {
    let fail = true;
    const cache = createSignatureCache(async () => {
      if (fail) throw new Error("no");
      return "u";
    });
    expect(await cache.get("f")).toBeNull();
    fail = false;
    expect((await cache.get("f"))?.url).toBe("u");
  });
  it("schedules the refresh a minute early, never under 5 s", () => {
    expect(msUntilRefresh({ url: "u", expiresAt: 300_000 }, 0)).toBe(240_000);
    expect(msUntilRefresh({ url: "u", expiresAt: 1_000 }, 0)).toBe(5_000);
  });
});
