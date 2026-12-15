import { describe, expect, it } from "vitest";
import { matchMentionPeople, mentionHandleFor } from "./mention-people";

const people = [
  { id: "a", name: "Dr Monir Uddin" },
  { id: "b", name: "Md. Misbah Khan" },
  { id: "c", name: "Nadia Rahman" },
];

describe("mention people", () => {
  it("skips titles in the handle", () => {
    expect(mentionHandleFor("Dr Monir Uddin")).toBe("Monir");
    expect(mentionHandleFor("Md. Misbah Khan")).toBe("Misbah");
  });
  it("lists everyone for a bare @", () => {
    expect(matchMentionPeople(people, "")).toHaveLength(3);
  });
  it("matches any word of the name, case-insensitively", () => {
    expect(matchMentionPeople(people, "kh").map((p) => p.id)).toEqual(["b"]);
    expect(matchMentionPeople(people, "MON").map((p) => p.id)).toEqual(["a"]);
  });
  it("leaves out the signed-in person and caps the list", () => {
    expect(matchMentionPeople(people, "", "a").map((p) => p.id)).toEqual(["b", "c"]);
    expect(matchMentionPeople(people, "", undefined, 2)).toHaveLength(2);
  });
});
