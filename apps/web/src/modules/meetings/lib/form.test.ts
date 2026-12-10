import { describe, expect, it } from "vitest";
import { apiFieldErrors, draftTimes, draftToInput, emptyDraft, validateDraft, validateField, type MeetingDraft } from "./form";

const NOW = "2026-11-18T04:30:00Z"; // Wed 18 Nov 2026, 10:30 Dhaka
const rules = { now: NOW, projectRequired: false };

function valid(overrides: Partial<MeetingDraft> = {}): MeetingDraft {
  return {
    ...emptyDraft(NOW),
    title: "Scriptor planning",
    projectId: "prj_scriptor",
    date: "2026-11-19",
    startTime: "15:00",
    endTime: "16:00",
    link: "https://meet.google.com/abc-defg-hij",
    inviteeIds: ["usr_misbah"],
    ...overrides,
  };
}

describe("emptyDraft", () => {
  it("starts at the next full hour today", () => {
    expect(emptyDraft(NOW)).toMatchObject({ date: "2026-11-18", startTime: "11:00", endTime: "13:00", kind: "online" });
  });

  it("moves to 10:00 tomorrow late in the day", () => {
    expect(emptyDraft("2026-11-18T12:10:00Z")).toMatchObject({ date: "2026-11-19", startTime: "10:00", endTime: "12:00" });
  });
});

describe("start time only", () => {
  it("does not accept a start in the last minute of the day, where no end fits", () => {
    expect(validateField("startTime", valid({ startTime: "23:59", endTime: "23:59" }), rules)).toBe("Choose a start time before 11:59 PM.");
  });
});

describe("validating the meeting form", () => {
  it("accepts a complete draft", () => {
    expect(validateDraft(valid(), rules)).toEqual({});
  });

  it("says how to fix each field", () => {
    const errors = validateDraft(valid({ title: " ", endTime: "14:00", link: "meet.google.com/x", inviteeIds: [] }), rules);
    expect(errors).toEqual({
      title: "Enter a title, for example \"Scriptor weekly sync\".",
      endTime: "Choose how long the meeting lasts.",
      link: "Paste the meeting link, starting with https://.",
      inviteeIds: "Invite at least one person.",
    });
  });

  it("asks for a place instead of a link for in-person meetings", () => {
    const errors = validateDraft(valid({ kind: "in-person", link: "", place: "" }), rules);
    expect(Object.keys(errors)).toEqual(["place"]);
  });

  it("blocks start times in the past, except an unchanged one when editing", () => {
    const past = valid({ date: "2026-11-18", startTime: "09:00", endTime: "09:30" });
    expect(validateField("startTime", past, rules)).toBe("Choose a start time later than now.");
    expect(validateField("startTime", past, { ...rules, originalStart: "2026-11-18T03:00:00.000Z" })).toBeUndefined();
  });

  it("checks the repeat fields only when they are shown", () => {
    const custom = valid({ repeat: { repeat: "custom", every: "0", unit: "week", ends: "never", until: "", count: "" } });
    expect(validateDraft(custom, rules)).toEqual({ repeatEvery: "Enter a number of weeks from 1 to 52.", repeatEnds: "Choose when a custom repeat ends." });
    expect(validateDraft(custom, { ...rules, repeatEditable: false })).toEqual({});
  });

  it("requires a project when the person may only call project meetings", () => {
    expect(validateField("projectId", valid({ projectId: "" }), { ...rules, projectRequired: true })).toBe("Choose the project this meeting is for.");
    expect(validateField("projectId", valid({ projectId: "" }), rules)).toBeUndefined();
  });
});

describe("draftToInput", () => {
  it("converts Dhaka times to UTC and keeps only the right location", () => {
    expect(draftToInput(valid({ place: "Room 2", postToChannel: true }))).toEqual({
      title: "Scriptor planning",
      start: "2026-11-19T09:00:00.000Z",
      end: "2026-11-19T10:00:00.000Z",
      kind: "online",
      link: "https://meet.google.com/abc-defg-hij",
      place: undefined,
      projectId: "prj_scriptor",
      inviteeIds: ["usr_misbah"],
      agenda: "",
      postToChannel: true,
      recurrence: null,
    });
  });

  it("sends the repeat rule unless editing one meeting of a series", () => {
    const weekly = valid({ repeat: { repeat: "weekly", every: "2", unit: "week", ends: "after", until: "", count: "4" } });
    expect(draftToInput(weekly).recurrence).toEqual({ frequency: "weekly", interval: 1, until: null, count: 4 });
    expect("recurrence" in draftToInput(weekly, false)).toBe(false);
  });

  it("never posts to a channel without a project", () => {
    expect(draftToInput(valid({ projectId: "", postToChannel: true })).postToChannel).toBe(false);
  });

  it("has no times until the end is after the start", () => {
    expect(draftTimes({ date: "2026-11-19", startTime: "15:00", endTime: "15:00" })).toBeNull();
  });

  it("maps API field errors onto form fields", () => {
    expect(apiFieldErrors({ start: "Too early", inviteeIds: "Nope", other: "x" })).toEqual({ startTime: "Too early", inviteeIds: "Nope" });
  });
});
