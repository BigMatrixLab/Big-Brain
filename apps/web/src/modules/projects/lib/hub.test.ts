import { describe, expect, it } from "vitest";
import type { ProjectLogbookMention, ProjectMemberAvailability } from "@big-brain/types";
import { groupMentionsByWeek, leaveWord, membersOff, offDaysLabel, splitReferences, teamWeek } from "./hub";

const role = { id: "r", name: "Researcher", color: "#1d4ed8", defaultLevel: "member" as const };
const person = (id: string) => ({ id, name: id, role });

describe("project hub helpers", () => {
  it("finds the Sunday to Thursday week in Dhaka", () => {
    expect(teamWeek(new Date("2026-11-18T04:30:00Z"))).toEqual({ from: "2026-11-15", to: "2026-11-19" });
    // Sunday 00:30 Dhaka is still Saturday in UTC.
    expect(teamWeek(new Date("2026-11-21T18:30:00Z"))).toEqual({ from: "2026-11-22", to: "2026-11-26" });
    // Friday belongs to the week just ended.
    expect(teamWeek(new Date("2026-11-20T06:00:00Z"))).toEqual({ from: "2026-11-15", to: "2026-11-19" });
  });

  it("writes the days off as runs", () => {
    expect(offDaysLabel(["2026-11-17"])).toBe("Tue");
    expect(offDaysLabel(["2026-11-17", "2026-11-18", "2026-11-19"])).toBe("Tue to Thu");
    expect(offDaysLabel(["2026-11-19", "2026-11-15", "2026-11-16"])).toBe("Sun to Mon, Thu");
  });

  it("names the leave type only when the API sent it", () => {
    const block = { id: "l", startOn: "2026-11-17", endOn: "2026-11-17", part: "full" as const, halfDays: 2, status: "approved" as const };
    const redacted: ProjectMemberAvailability = { person: person("a"), blocks: [{ ...block, redacted: true }], leaveDays: ["2026-11-17"] };
    const open: ProjectMemberAvailability = { person: person("b"), blocks: [{ ...block, redacted: false, type: { id: "t", name: "Casual", code: "CL" } }], leaveDays: ["2026-11-17"] };
    expect(leaveWord(redacted)).toBe("On leave");
    expect(leaveWord(open)).toBe("Casual");
    expect(membersOff([redacted, { person: person("c"), blocks: [], leaveDays: [] }, open]).map((m) => m.person.id)).toEqual(["a", "b"]);
  });

  it("groups mentions by week in order", () => {
    const m = (weekId: string, lineId: string): ProjectLogbookMention => ({ person: person("p"), weekId, lineId, line: "x", references: [], submittedAt: "2026-11-18T00:00:00Z" });
    const groups = groupMentionsByWeek([m("2026-11-15", "a"), m("2026-11-15", "b"), m("2026-11-08", "c")]);
    expect(groups.map((g) => [g.weekId, g.items.length])).toEqual([["2026-11-15", 2], ["2026-11-08", 1]]);
  });

  it("splits a line around card references", () => {
    expect(splitReferences("Merged the export (SCR-43) and SCR-9", ["SCR-43", "SCR-9"])).toEqual([
      { text: "Merged the export (" },
      { text: "SCR-43", ref: "SCR-43" },
      { text: ") and " },
      { text: "SCR-9", ref: "SCR-9" },
    ]);
    expect(splitReferences("fixed scr-42 today", ["SCR-42"])).toEqual([{ text: "fixed " }, { text: "scr-42", ref: "SCR-42" }, { text: " today" }]);
    expect(splitReferences("no refs", [])).toEqual([{ text: "no refs" }]);
  });
});
