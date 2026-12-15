import { describe, expect, it } from "vitest";
import { clearSession, guestPerson, loadSession, nameProblem, passwordProblem, saveSession, stageOf } from "./guest-join";

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}

describe("guest join page logic", () => {
  it("maps the server's state to a stage", () => {
    expect(stageOf({ state: "open" })).toBe("form");
    expect(stageOf({ state: "early" })).toBe("early");
    expect(stageOf({ state: "ended" })).toBe("ended");
  });

  it("asks for a name and says how to fix it", () => {
    expect(nameProblem("   ")).toMatch(/Enter your name/);
    expect(nameProblem("A".repeat(61))).toMatch(/60/);
    expect(nameProblem(" Pat ")).toBeUndefined();
  });

  it("asks for a password only when the meeting has one", () => {
    expect(passwordProblem("", true)).toMatch(/password/);
    expect(passwordProblem("x", true)).toBeUndefined();
    expect(passwordProblem("", false)).toBeUndefined();
  });

  it("keeps the token for one link and forgets it", () => {
    const s = memory();
    expect(loadSession(s, "abc")).toBeNull();
    saveSession(s, "abc", { guestToken: "t.1", name: "Pat" });
    expect(loadSession(s, "abc")).toEqual({ token: "t.1", name: "Pat" });
    expect(loadSession(s, "other")).toBeNull();
    clearSession(s, "abc");
    expect(loadSession(s, "abc")).toBeNull();
  });

  it("ignores damaged stored data", () => {
    const s = memory();
    s.setItem("bb-guest:abc", "{oops");
    expect(loadSession(s, "abc")).toBeNull();
    s.setItem("bb-guest:abc", JSON.stringify({ token: 5 }));
    expect(loadSession(s, "abc")).toBeNull();
  });

  it("shows a guest as a person with their id and name", () => {
    expect(guestPerson({ guestId: "gst_1", name: "Pat" })).toMatchObject({ id: "gst_1", name: "Pat", level: "member" });
  });
});
