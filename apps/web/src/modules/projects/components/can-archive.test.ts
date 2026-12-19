import { describe, expect, it } from "vitest";
import { canArchiveFromList } from "./can-archive";

const p = (status: string, canManage: boolean) =>
  ({ status, permissions: { canManage } }) as Parameters<typeof canArchiveFromList>[0];

describe("canArchiveFromList", () => {
  it("is true for an active project the viewer can manage", () => {
    expect(canArchiveFromList(p("active", true))).toBe(true);
  });
  it("is false for members who cannot manage", () => {
    expect(canArchiveFromList(p("active", false))).toBe(false);
  });
  it("is false for an already archived project", () => {
    expect(canArchiveFromList(p("archived", true))).toBe(false);
  });
});
