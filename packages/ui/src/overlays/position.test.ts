import { describe, expect, it } from "vitest";
import { placePopover } from "./position";

const viewport = { width: 1280, height: 800 };
const menu = { width: 240, height: 200 };

describe("placePopover", () => {
  it("opens below the trigger, lined up with its start edge", () => {
    const p = placePopover({ top: 100, left: 300, width: 120, height: 36 }, menu, viewport);
    expect(p).toMatchObject({ side: "bottom", top: 142, left: 300 });
  });

  it("lines up end edges when asked", () => {
    const p = placePopover({ top: 100, left: 300, width: 120, height: 36 }, menu, viewport, { align: "end" });
    expect(p.left).toBe(180);
  });

  it("flips above when there is no room below and more above", () => {
    const p = placePopover({ top: 700, left: 300, width: 120, height: 36 }, menu, viewport);
    expect(p.side).toBe("top");
    expect(p.top).toBe(700 - 6 - 200);
  });

  it("stays below and limits its height when below still has more room", () => {
    const p = placePopover({ top: 300, left: 0, width: 120, height: 36 }, { width: 240, height: 900 }, viewport);
    expect(p.side).toBe("bottom");
    expect(p.maxHeight).toBe(800 - 336 - 6 - 8);
  });

  it("keeps the popover inside the viewport horizontally", () => {
    expect(placePopover({ top: 0, left: 1200, width: 60, height: 36 }, menu, viewport).left).toBe(1280 - 8 - 240);
    expect(placePopover({ top: 0, left: 2, width: 60, height: 36 }, menu, viewport, { align: "end" }).left).toBe(8);
  });
});
