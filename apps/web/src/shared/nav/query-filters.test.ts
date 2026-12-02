import { describe, expect, it } from "vitest";
import { parseEnumParam } from "./query-filters";

describe("parseEnumParam", () => {
  const allowed = ["active", "archived"] as const;

  it("returns a known value", () => {
    expect(parseEnumParam("archived", allowed, "active")).toBe("archived");
  });

  it("falls back for an unknown, empty or missing value", () => {
    expect(parseEnumParam("nonsense", allowed, "active")).toBe("active");
    expect(parseEnumParam("", allowed, "active")).toBe("active");
    expect(parseEnumParam(null, allowed, "active")).toBe("active");
  });
});
