import { describe, expect, it } from "vitest";
import { fitWithin, needsShrink, shrunkName } from "./library-image";
import { entityScopeLabel, expiryInfo, historyText, parseTags, titleFromFileName } from "./library";

describe("fitWithin", () => {
  it("keeps images that already fit", () => {
    expect(fitWithin(1600, 1200)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(2400, 2400)).toEqual({ width: 2400, height: 2400 });
  });
  it("scales the longest side down to 2400 and keeps the ratio", () => {
    expect(fitWithin(4800, 3200)).toEqual({ width: 2400, height: 1600 });
    expect(fitWithin(3000, 6000)).toEqual({ width: 1200, height: 2400 });
  });
  it("never returns a zero side", () => {
    expect(fitWithin(100000, 10)).toEqual({ width: 2400, height: 1 });
  });
});

describe("needsShrink", () => {
  it("shrinks JPG and PNG over 1 MB only", () => {
    expect(needsShrink({ type: "image/jpeg", size: 1024 * 1024 + 1 })).toBe(true);
    expect(needsShrink({ type: "image/png", size: 3_000_000 })).toBe(true);
    expect(needsShrink({ type: "image/png", size: 1024 * 1024 })).toBe(false);
    expect(needsShrink({ type: "application/pdf", size: 9_000_000 })).toBe(false);
  });
  it("names the copy .jpg", () => {
    expect(shrunkName("scan.png")).toBe("scan.jpg");
    expect(shrunkName("scan")).toBe("scan.jpg");
  });
});

describe("titles and tags", () => {
  it("drops the extension", () => {
    expect(titleFromFileName("NDA with Acme.pdf")).toBe("NDA with Acme");
    expect(titleFromFileName("nda_acme_v2.final.docx")).toBe("nda acme v2.final");
    expect(titleFromFileName(".hidden")).toBe(".hidden");
  });
  it("splits tags and removes blanks and repeats", () => {
    expect(parseTags("grant, Grant;  ngo ,, \n legal")).toEqual(["grant", "ngo", "legal"]);
    expect(parseTags("")).toEqual([]);
  });
  it("names entities", () => {
    expect(entityScopeLabel("solutions")).toBe("Company");
    expect(entityScopeLabel("lab")).toBe("Lab");
    expect(entityScopeLabel(null)).toBe("Company and Lab");
  });
});

describe("expiryInfo", () => {
  it("says it in words", () => {
    expect(expiryInfo({ expiryStatus: "expired", daysToExpiry: -3 }).label).toBe("Expired");
    expect(expiryInfo({ expiryStatus: "soon", daysToExpiry: 0 }).label).toBe("Expires today");
    expect(expiryInfo({ expiryStatus: "soon", daysToExpiry: 1 }).label).toBe("Expires in 1 day");
    expect(expiryInfo({ expiryStatus: "soon", daysToExpiry: 12 }).label).toBe("Expires in 12 days");
    expect(expiryInfo({ expiryStatus: "ok", daysToExpiry: 200 }).label).toBe("Expires in 200 days");
    expect(expiryInfo({ expiryStatus: "none", daysToExpiry: null }).label).toBe("No expiry");
  });
});

describe("historyText", () => {
  it("reads like a sentence", () => {
    expect(historyText({ action: "created", oldValue: null, newValue: null })).toBe("Added the document");
    expect(historyText({ action: "version_added", oldValue: null, newValue: { version: 2 } })).toBe("Uploaded version 2");
    expect(historyText({ action: "edited", oldValue: { title: "a" }, newValue: { title: "b", expiresOn: "2027-01-01" } })).toBe(
      "Edited the title and expiry date",
    );
  });
});
