import { describe, expect, it } from "vitest";
import type { ChannelDetail, MeetingPlanningOptions, PersonRef } from "@big-brain/types";
import { meetingPrefill, PREFILL_MAX_MEMBERS } from "./meeting-prefill";

const person = (id: string) => ({ id, name: id, role: { id: "member", name: "Member", color: "#000" }, avatarUrl: null }) as unknown as PersonRef;
const members = (...ids: string[]) => ids.map((id) => ({ ...person(id), handle: id, presence: "online" })) as ChannelDetail["members"];

const planning = (over: Partial<MeetingPlanningOptions> = {}): MeetingPlanningOptions => ({
  canCreate: true,
  canCreateWithoutProject: false,
  projects: [{ id: "prj_a", name: "A", key: "A", memberIds: ["me", "u1", "u2"], canCreate: true } as never],
  people: [person("me"), person("u1"), person("u2"), person("u3")],
  ...over,
});
const channel = (over: Partial<ChannelDetail> = {}) =>
  ({ kind: "project", name: "a", projectId: "prj_a", archived: false, memberCount: 4, members: members("me", "u1", "u2", "gone"), ...over }) as ChannelDetail;

describe("meetingPrefill", () => {
  it("fills the project and the members, without the organiser and without anyone deactivated", () => {
    expect(meetingPrefill(channel(), "me", planning())).toEqual({ allowed: true, projectId: "prj_a", inviteeIds: ["u1", "u2"] });
  });

  it("only offers project members for a project channel", () => {
    const result = meetingPrefill(channel({ members: members("me", "u1", "u3") }), "me", planning());
    expect(result.inviteeIds).toEqual(["u1"]);
  });

  it("is not allowed when the viewer cannot call this meeting", () => {
    expect(meetingPrefill(channel(), "me", planning({ canCreate: false })).allowed).toBe(false);
    expect(meetingPrefill(channel(), "me", planning({ projects: [{ id: "prj_a", name: "A", key: "A", memberIds: [], canCreate: false } as never] })).allowed).toBe(false);
    expect(meetingPrefill(channel({ kind: "company", projectId: null }), "me", planning()).allowed).toBe(false);
    expect(meetingPrefill(channel({ archived: true }), "me", planning()).allowed).toBe(false);
  });

  it("allows a company channel only to people who may call a company-wide meeting, with no project", () => {
    const result = meetingPrefill(channel({ kind: "company", projectId: null, members: members("me", "u1", "u3") }), "me", planning({ canCreateWithoutProject: true }));
    expect(result).toEqual({ allowed: true, projectId: undefined, inviteeIds: ["u1", "u3"] });
  });

  it("is not for direct messages", () => {
    expect(meetingPrefill(channel({ kind: "dm", projectId: null }), "me", planning({ canCreateWithoutProject: true })).allowed).toBe(false);
  });

  it("adds nobody for a big channel and says so", () => {
    const big = meetingPrefill(channel({ memberCount: PREFILL_MAX_MEMBERS + 1 }), "me", planning());
    expect(big).toMatchObject({ allowed: true, projectId: "prj_a", inviteeIds: [] });
    expect(big.notice).toContain("31 members");
    expect(meetingPrefill(channel({ memberCount: PREFILL_MAX_MEMBERS }), "me", planning()).inviteeIds).toEqual(["u1", "u2"]);
  });
});
