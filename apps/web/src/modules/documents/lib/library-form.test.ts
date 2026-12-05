import { describe, expect, it } from "vitest";
import { changedFields, EMPTY_LIBRARY_FORM, toFields, validateLibraryForm } from "./library-form";

describe("library form", () => {
  const valid = { ...EMPTY_LIBRARY_FORM, title: "NDA with Acme", categoryId: "lcat_nda" };
  it("accepts a minimal form", () => {
    expect(validateLibraryForm(valid)).toEqual({});
  });
  it("says how to fix each problem", () => {
    const errors = validateLibraryForm({ ...EMPTY_LIBRARY_FORM, signedOn: "2026-11-20", expiresOn: "2026-10-01" });
    expect(errors.title).toMatch(/Enter a title/);
    expect(errors.categoryId).toMatch(/Choose a category/);
    expect(errors.expiresOn).toMatch(/on or after the signed date/);
  });
  it("limits tags", () => {
    const tags = Array.from({ length: 21 }, (_, i) => `t${i}`).join(", ");
    expect(validateLibraryForm({ ...valid, tagsText: tags }).tagsText).toMatch(/up to 20 tags/);
  });
  it("turns blanks into null and Company and Lab into null scope", () => {
    expect(toFields({ ...valid, counterparty: "  " })).toMatchObject({ entityScope: null, counterparty: null, projectId: null, tags: [] });
    expect(toFields({ ...valid, entity: "lab" }).entityScope).toBe("lab");
  });
  it("sends only changed fields", () => {
    expect(changedFields(valid, valid)).toEqual({});
    expect(changedFields(valid, { ...valid, title: "NDA 2", tagsText: "a" })).toEqual({ title: "NDA 2", tags: ["a"] });
  });
});
