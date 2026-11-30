import { describe, expect, it } from "vitest";
import type { Offboarding } from "@big-brain/types";
import { CANCEL, KEEP, UNASSIGN, answeredCount, buildOffboardInput, emptyChoices, leadKey, requestKey } from "./offboard-plan";

const project = { id: "prj_a", name: "Scriptor", key: "SCR" };
const held = {
  cards: [
    { id: "c1", reference: "SCR-1", title: "One", dueOn: null, project },
    { id: "c2", reference: "SCR-2", title: "Two", dueOn: null, project },
    { id: "c3", reference: "SCR-3", title: "Three", dueOn: null, project },
  ],
  leadership: [{ project, role: "lead", replacementRequired: true }],
  meetings: [{ id: "m1", series: false, title: "Sync", startsAt: "2026-12-01T04:00:00Z", project: null, inviteeCount: 2 }],
  requests: [
    { kind: "expense", id: "e1", label: "EXP-1" },
    { kind: "leave", id: "l1", label: "Leave" },
  ],
  fundCalls: [{ id: "f1", title: "Grant", funder: "Funder", stage: "applying" }],
} as unknown as Offboarding;

describe("buildOffboardInput", () => {
  it("skips every item that has no answer", () => {
    const input = buildOffboardInput(held, emptyChoices());
    expect(input).toEqual({ deactivateOn: null });
    expect(answeredCount(input)).toBe(0);
  });

  it("reassigns one card, unassigns another and leaves the third out", () => {
    const c = emptyChoices();
    c.cards = { c1: "usr_x", c2: UNASSIGN, c3: KEEP };
    expect(buildOffboardInput(held, c).cards).toEqual([
      { cardId: "c1", assignTo: "usr_x" },
      { cardId: "c2", assignTo: null },
    ]);
  });

  it("maps leads, meetings, requests and fund calls", () => {
    const c = emptyChoices();
    c.leads[leadKey("prj_a", "lead")] = "usr_y";
    c.meetings.m1 = CANCEL;
    c.requests[requestKey("expense", "e1")] = "approve";
    c.requests[requestKey("leave", "l1")] = KEEP;
    c.fundCalls.f1 = "usr_z";
    c.deactivateOn = "2026-12-04";
    const input = buildOffboardInput(held, c);
    expect(input.leads).toEqual([{ projectId: "prj_a", role: "lead", replaceWith: "usr_y" }]);
    expect(input.meetings).toEqual([{ meetingId: "m1", action: "cancel" }]);
    expect(input.requests).toEqual([{ kind: "expense", id: "e1", action: "approve" }]);
    expect(input.fundCalls).toEqual([{ id: "f1", ownerId: "usr_z" }]);
    expect(input.deactivateOn).toBe("2026-12-04");
    expect(answeredCount(input)).toBe(4);
  });

  it("hands a meeting to a person", () => {
    const c = emptyChoices();
    c.meetings.m1 = "usr_q";
    expect(buildOffboardInput(held, c).meetings).toEqual([{ meetingId: "m1", action: "handover", to: "usr_q" }]);
  });
});
