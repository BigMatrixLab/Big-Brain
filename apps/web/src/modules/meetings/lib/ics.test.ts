import { describe, expect, it } from "vitest";
import { buildIcs, icsEscape, icsFileName, icsFold, icsTimestamp, type IcsMeeting } from "./ics";

const meeting: IcsMeeting = {
  id: "mtg_sync",
  title: "Scriptor weekly sync",
  start: "2026-11-18T05:00:00.000Z",
  end: "2026-11-18T06:00:00.000Z",
  kind: "in-person",
  place: "Solutions meeting room, 3rd floor",
  link: null,
  agenda: "Status of the PDF export fix.\nAny blockers; questions.",
  status: "scheduled",
  organizer: { id: "usr_farhan", name: "Farhan Mahmud", role: { id: "r", name: "Software Developer", color: "#7e22ce", defaultLevel: "member" } },
  updatedAt: "2026-11-10T04:00:00.000Z",
};

describe("ics helpers", () => {
  it("writes UTC timestamps without separators", () => {
    expect(icsTimestamp("2026-11-18T05:00:00.000Z")).toBe("20261118T050000Z");
  });

  it("escapes commas, semicolons, backslashes and line breaks", () => {
    expect(icsEscape("a, b; c\\d\ne")).toBe("a\\, b\\; c\\\\d\\ne");
  });

  it("folds long lines at 75 octets", () => {
    const folded = icsFold(`DESCRIPTION:${"x".repeat(100)}`);
    const [first, second] = folded.split("\r\n");
    expect(first).toHaveLength(75);
    expect(second!.startsWith(" ")).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe(`DESCRIPTION:${"x".repeat(100)}`);
  });

  it("does not split a multi-byte character", () => {
    const folded = icsFold(`SUMMARY:${"সভা".repeat(20)}`);
    for (const line of folded.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(`SUMMARY:${"সভা".repeat(20)}`);
  });

  it("names the file after the title and day", () => {
    expect(icsFileName("Scriptor weekly sync!", "2026-11-18")).toBe("scriptor-weekly-sync-2026-11-18.ics");
    expect(icsFileName("সভা", "2026-11-18")).toBe("meeting-2026-11-18.ics");
  });
});

describe("buildIcs", () => {
  it("builds one event with CRLF line ends", () => {
    const ics = buildIcs(meeting, { now: "2026-11-18T04:30:00.000Z", url: "https://example.test/meetings/view/?id=mtg_sync" });
    const lines = ics.replace(/\r\n /g, "").split("\r\n");
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(lines).toContain("BEGIN:VEVENT");
    expect(lines).toContain("UID:mtg_sync@big-brain");
    expect(lines).toContain("DTSTART:20261118T050000Z");
    expect(lines).toContain("DTEND:20261118T060000Z");
    expect(lines).toContain("DTSTAMP:20261118T043000Z");
    expect(lines).toContain("SUMMARY:Scriptor weekly sync");
    expect(lines).toContain("LOCATION:Solutions meeting room\\, 3rd floor");
    expect(lines).toContain("STATUS:CONFIRMED");
    expect(lines.find((l) => l.startsWith("DESCRIPTION:"))).toContain("Any blockers\\; questions.");
    expect(lines).toContain("URL:https://example.test/meetings/view/?id=mtg_sync");
  });

  it("uses the link for online meetings and marks cancelled ones", () => {
    const ics = buildIcs({ ...meeting, kind: "online", place: null, link: "https://meet.google.com/abc-defg-hij", status: "cancelled" });
    expect(ics).toContain("LOCATION:https://meet.google.com/abc-defg-hij");
    expect(ics).toContain("URL:https://meet.google.com/abc-defg-hij");
    expect(ics).toContain("STATUS:CANCELLED");
  });
});
