import { describe, expect, it } from "vitest";
import { describeRange, getPageItems, rangeParts, type PageItem } from "./page-items";

const show = (items: PageItem[]) => items.map((i) => (i.type === "gap" ? "..." : String(i.page))).join(" ");

describe("getPageItems", () => {
  it("matches the preview: page 2 of 16", () => {
    expect(show(getPageItems(2, 16))).toBe("1 2 3 ... 16");
  });

  it("shows gaps on both sides in the middle", () => {
    expect(show(getPageItems(8, 16))).toBe("1 ... 7 8 9 ... 16");
  });

  it("shows a single hidden page instead of an ellipsis", () => {
    expect(show(getPageItems(4, 16))).toBe("1 2 3 4 5 ... 16");
    expect(show(getPageItems(16, 16))).toBe("1 ... 15 16");
  });

  it("handles short lists and clamps the page", () => {
    expect(show(getPageItems(1, 1))).toBe("1");
    expect(show(getPageItems(9, 3))).toBe("1 2 3");
    expect(getPageItems(1, 0)).toEqual([]);
  });
});

describe("describeRange", () => {
  it("says what is shown, with Indian grouping", () => {
    expect(describeRange(2, 20, 312)).toBe("21 to 40 of 312");
    expect(describeRange(16, 20, 312)).toBe("301 to 312 of 312");
    expect(describeRange(1, 50, 125000)).toBe("1 to 50 of 1,25,000");
    expect(describeRange(1, 20, 0)).toBe("0 of 0");
  });
});

describe("rangeParts", () => {
  it("splits the range for the bold half", () => {
    expect(rangeParts(2, 25, 132)).toEqual({ shown: "26 to 50", total: "132" });
    expect(rangeParts(1, 50, 125000)).toEqual({ shown: "1 to 50", total: "1,25,000" });
    expect(rangeParts(1, 20, 0)).toEqual({ shown: "0", total: "0" });
  });
});
