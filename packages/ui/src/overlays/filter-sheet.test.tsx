import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FilterSheet } from "./filter-sheet";

describe("FilterSheet", () => {
  it("shows a phone-only button with the count of active filters", () => {
    const out = renderToStaticMarkup(<FilterSheet activeCount={2}>x</FilterSheet>);
    expect(out).toContain("sm:hidden");
    expect(out).toContain("Filters (2)");
  });

  it("shows the plain label when nothing is on, and keeps the sheet closed", () => {
    const out = renderToStaticMarkup(<FilterSheet activeCount={0}>sheet body</FilterSheet>);
    expect(out).toContain("Filters");
    expect(out).not.toContain("(0)");
    expect(out).not.toContain("sheet body");
  });
});
