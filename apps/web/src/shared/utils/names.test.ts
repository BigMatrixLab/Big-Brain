import { describe, expect, it } from "vitest";
import { firstName } from "./names";

describe("firstName", () => {
  it("skips titles", () => {
    expect(firstName("Dr Monir Uddin")).toBe("Monir");
    expect(firstName("Md. Rafiul Islam")).toBe("Rafiul");
  });
  it("returns the first word otherwise", () => {
    expect(firstName("Misbah Khan")).toBe("Misbah");
    expect(firstName("  Imran ")).toBe("Imran");
    expect(firstName("")).toBe("");
  });
});
