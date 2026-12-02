import { describe, expect, it } from "vitest";
import { drilldown, linkName } from "./drilldown";

describe("drilldown", () => {
  it("links each number to a list with its filter in the address", () => {
    expect(drilldown.activeProjects()).toBe("/projects/?status=active");
    expect(drilldown.overdueCards("prj_a")).toBe("/projects/board/?id=prj_a&filter=overdue");
    expect(drilldown.openCards("prj_a")).toBe("/projects/board/?id=prj_a");
    expect(drilldown.logBook("2026-11-29", "missing")).toBe("/logbook/team/?week=2026-11-29&status=missing");
    expect(drilldown.meetings()).toBe("/meetings/?filter=next7");
    expect(drilldown.team()).toBe("/people/?status=active");
    expect(drilldown.approvals()).toBe("/finance/requests/?tab=approvals");
  });
});

describe("linkName", () => {
  it("names the number and says where the link goes", () => {
    expect(linkName(12, "overdue card")).toBe("12 overdue cards, open the list");
    expect(linkName(1, "overdue card")).toBe("1 overdue card, open the list");
    expect(linkName(4, "person", "people")).toBe("4 people, open the list");
  });
});
