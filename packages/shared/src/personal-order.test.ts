import { describe, expect, it } from "vitest";
import { inPersonalOrder, mergeOrder, moveBeside, moveBy } from "./personal-order";

const rows = (ids: string) => [...ids].map((id) => ({ id }));
const text = (list: { id: string }[]) => list.map((r) => r.id).join("");

describe("personal order", () => {
  it("puts placed ones first and the rest after, in the list's own order", () => {
    expect(text(inPersonalOrder(rows("abcd"), ["c", "a"]))).toBe("cabd");
    expect(text(inPersonalOrder(rows("abcd"), []))).toBe("abcd");
    expect(text(inPersonalOrder(rows("ab"), ["gone", "b"]))).toBe("ba");
  });
  it("arranges part of a list without moving the hidden ones", () => {
    expect(mergeOrder([..."abcde"], ["d", "b"]).join("")).toBe("adcbe");
    expect(mergeOrder([..."abc"], ["x", "c", "c", "a"]).join("")).toBe("cba");
  });
  it("moves beside another, in both directions", () => {
    expect(moveBeside([..."abcd"], "a", "c", "after").join("")).toBe("bcad");
    expect(moveBeside([..."abcd"], "d", "b", "before").join("")).toBe("adbc");
    expect(moveBeside([..."abc"], "b", "b", "after").join("")).toBe("abc");
  });
  it("moves to the top, up and down, and stops at the ends", () => {
    expect(moveBy([..."abc"], "c", "top").join("")).toBe("cab");
    expect(moveBy([..."abc"], "b", "up").join("")).toBe("bac");
    expect(moveBy([..."abc"], "b", "down").join("")).toBe("acb");
    expect(moveBy([..."abc"], "a", "up").join("")).toBe("abc");
    expect(moveBy([..."abc"], "c", "down").join("")).toBe("abc");
  });
});
