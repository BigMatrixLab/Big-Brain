import { describe, expect, it } from "vitest";
import type { ProjectMember } from "@big-brain/types";
import { entityChoice, entityIdsFor, entityLabel, fileKind, fileTypeLabel, groupByDay, joinNames, plural, sortMembers } from "./project";

const role = { id: "r", name: "Researcher", color: "#1d4ed8", defaultLevel: "member" as const };
const member = (id: string, name: string, projectRole: ProjectMember["projectRole"]): ProjectMember => ({
  person: { id, name, role },
  projectRole,
  addedAt: "2026-01-01T00:00:00Z",
});

describe("project helpers", () => {
  it("names entities", () => {
    expect(entityLabel(["lab"])).toBe("Lab");
    expect(entityLabel(["lab", "solutions"])).toBe("Solutions and Lab");
    expect(entityChoice(["solutions", "lab"])).toBe("both");
    expect(entityIdsFor("both")).toEqual(["solutions", "lab"]);
    expect(entityIdsFor("lab")).toEqual(["lab"]);
  });

  it("sorts members: Leads, the Overseer, then by name", () => {
    const sorted = sortMembers([member("1", "Zara", "member"), member("2", "Amin", "member"), member("3", "Rafi", "overseer"), member("4", "Farhan", "lead")]);
    expect(sorted.map((m) => m.person.name)).toEqual(["Farhan", "Rafi", "Amin", "Zara"]);
  });

  it("joins names and counts", () => {
    expect(joinNames(["A"])).toBe("A");
    expect(joinNames(["A", "B", "C"])).toBe("A, B and C");
    expect(plural(1, "card")).toBe("1 card");
    expect(plural(3, "card")).toBe("3 cards");
  });

  it("groups a feed by Dhaka day", () => {
    const groups = groupByDay([{ at: "2026-11-18T03:00:00Z" }, { at: "2026-11-17T19:00:00Z" }, { at: "2026-11-17T17:00:00Z" }]);
    // 19:00 UTC on the 17th is 01:00 on the 18th in Dhaka.
    expect(groups.map((g) => [g.day, g.items.length])).toEqual([
      ["2026-11-18", 2],
      ["2026-11-17", 1],
    ]);
  });

  it("picks file kinds and type labels", () => {
    expect(fileKind("image/png")).toBe("image");
    expect(fileKind("text/csv")).toBe("spreadsheet");
    expect(fileKind("application/octet-stream", "budget.xlsx")).toBe("spreadsheet");
    expect(fileKind("application/pdf")).toBe("document");
    expect(fileTypeLabel("spec.pdf")).toBe("PDF");
    expect(fileTypeLabel("README")).toBe("File");
  });
});
