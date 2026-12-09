import type { ProjectNoteSummary } from "@big-brain/types";

/** Notes whose title or preview holds every word of the query (case ignored). An empty query keeps all. */
export function filterNotes(notes: readonly ProjectNoteSummary[], query: string): ProjectNoteSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...notes];
  return notes.filter((n) => {
    const hay = `${n.title} ${n.preview}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Pinned first, then the most recently edited. */
export function sortNotes(notes: readonly ProjectNoteSummary[]): ProjectNoteSummary[] {
  return [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export interface NoteGroups {
  pinned: ProjectNoteSummary[];
  others: ProjectNoteSummary[];
}

export function groupNotes(notes: readonly ProjectNoteSummary[]): NoteGroups {
  const sorted = sortNotes(notes);
  return { pinned: sorted.filter((n) => n.pinned), others: sorted.filter((n) => !n.pinned) };
}
