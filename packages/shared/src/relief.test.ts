import { expect, it } from "vitest";
import { dueAtFromDay, noReturnAt, pastNoReturn } from "./relief";

it("puts the Point of No Return 24 hours before 18:00 Dhaka on the due day", () => {
  expect(dueAtFromDay("2026-11-20")).toBe("2026-11-20T12:00:00.000Z");
  const at = noReturnAt("2026-11-20");
  expect(at).toBe("2026-11-19T12:00:00.000Z");
  expect(pastNoReturn(at, Date.parse("2026-11-19T11:59:59Z"))).toBe(false);
  expect(pastNoReturn(at, Date.parse("2026-11-19T12:00:00Z"))).toBe(true);
});

it("has none without a due date", () => {
  expect(noReturnAt(null)).toBeNull();
  expect(pastNoReturn(null, Date.now())).toBe(false);
});
