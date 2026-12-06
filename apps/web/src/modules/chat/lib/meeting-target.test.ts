import { describe, expect, it } from "vitest";
import type { MeetingSummary } from "@big-brain/types";
import { joinableMeeting, meetingTarget } from "./meeting-target";

const NOW = Date.parse("2026-12-06T08:00:00Z");
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

function meeting(id: string, startMin: number, endMin: number, extra: Partial<MeetingSummary> = {}): MeetingSummary {
  return { id, title: `Meeting ${id}`, start: at(startMin), end: at(endMin), status: "scheduled", kind: "online", link: "https://meet.example.com/abc", ...extra } as MeetingSummary;
}

describe("Join meeting in a project channel", () => {
  it("joins the meeting on now before one starting soon", () => {
    const list = [meeting("soon", 20, 50), meeting("now", -10, 20)];
    expect(joinableMeeting(list, NOW)?.id).toBe("now");
  });

  it("skips cancelled, in-person, linkless and far-off meetings", () => {
    const list = [
      meeting("cancelled", -5, 30, { status: "cancelled" }),
      meeting("room", -5, 30, { kind: "in-person" }),
      meeting("nolink", -5, 30, { link: null }),
      meeting("later", 90, 120),
    ];
    expect(joinableMeeting(list, NOW)).toBeNull();
  });

  it("opens an outside link in a new tab, and an in-app room in Chat", () => {
    expect(meetingTarget("/projects/view/?id=prj_a&tab=meetings", [meeting("x", -5, 30)], null, NOW)).toMatchObject({ kind: "external", href: "https://meet.example.com/abc", detail: "On now" });
    const inApp = meeting("y", 15, 45, { link: "https://big-brain.invalid/voice/?room=vc_a" });
    expect(meetingTarget("/projects/view/?id=prj_a&tab=meetings", [inApp], null, NOW)).toMatchObject({ kind: "room", roomId: "vc_a", detail: "Starts in 15 min" });
  });

  it("falls back to the project's voice channel, then its Meetings tab", () => {
    expect(meetingTarget("/projects/view/?id=prj_a&tab=meetings", [], { id: "vc_a", name: "Scriptor voice" }, NOW)).toMatchObject({ kind: "room", roomId: "vc_a" });
    expect(meetingTarget("/projects/view/?id=prj_a&tab=meetings", [], null, NOW)).toMatchObject({ kind: "meetings" });
    expect((meetingTarget("/projects/view/?id=prj_a&tab=meetings", [], null, NOW) as { href: string }).href).toContain("tab=meetings");
  });
});
