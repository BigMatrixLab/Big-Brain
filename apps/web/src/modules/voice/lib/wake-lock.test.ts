import { describe, expect, it } from "vitest";
import { holdScreenAwake, isTouchDevice } from "./wake-lock";

describe("wake lock", () => {
  it("does nothing off a touch screen (no window here)", () => {
    expect(isTouchDevice()).toBe(false);
    expect(() => holdScreenAwake()()).not.toThrow();
  });
});
