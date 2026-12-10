import { describe, expect, it } from "vitest";
import type { ProjectNoteSummary } from "@big-brain/types";
import { filterNotes, groupNotes } from "./note-filter";

const person = { id: "u1", name: "Ayesha", role: "member", avatarUrl: undefined } as unknown as ProjectNoteSummary["author"];
function note(id: string, title: string, preview: string, pinned: boolean, updatedAt: string): ProjectNoteSummary {
  return { id, title, preview, pinned, author: person, updatedBy: person, createdAt: updatedAt, updatedAt, editableByOthers: false,
    locked: false,
    visibleTo: [], canEdit: true, canManage: true };
}
const NOTES = [
  note("a", "Kickoff agenda", "Budget and timeline", false, "2026-11-01T00:00:00Z"),
  note("b", "Release checklist", "Tag the build", false, "2026-11-05T00:00:00Z"),
  note("c", "Old pinned", "Keep me", true, "2026-10-01T00:00:00Z"),
];

describe("filterNotes", () => {
  it("keeps all for an empty query", () => expect(filterNotes(NOTES, "  ")).toHaveLength(3));
  it("matches title or preview, any case", () => {
    expect(filterNotes(NOTES, "BUDGET").map((n) => n.id)).toEqual(["a"]);
    expect(filterNotes(NOTES, "release").map((n) => n.id)).toEqual(["b"]);
  });
  it("needs every word", () => expect(filterNotes(NOTES, "kickoff tag")).toHaveLength(0));
});

describe("groupNotes", () => {
  it("puts pinned apart and sorts by newest edit", () => {
    const g = groupNotes(NOTES);
    expect(g.pinned.map((n) => n.id)).toEqual(["c"]);
    expect(g.others.map((n) => n.id)).toEqual(["b", "a"]);
  });
});
