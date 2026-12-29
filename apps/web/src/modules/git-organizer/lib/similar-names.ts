import type { GitRepository } from "@big-brain/types";

/** Words that say what kind of repository it is, not what it belongs to. */
const GENERIC = new Set(
  "admin android api app apps backend bot client code core dark dashboard data demo dev docker frontend front back github hub ios landing landingpage library main mobile mode model new old page portal prod project repo script scripts server service services simple site single software staging test testing tool tools update updated web website"
    .split(" "),
);
/** Endings often stuck to the name without a dash: "bshfrontend" belongs with "bshbackend". */
const STUCK = /(landingpage|frontend|backend|mobileapp|website|docker|server)$/i;

const singular = (word: string) => (word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word);

/** "ExamPrepBackend" and "exam-prep_backend" are both Exam, Prep, Backend. */
function wordsOf(name: string): string[] {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]{2,})([A-Z][a-z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => word.replace(STUCK, "") || word)
    .filter((word) => word.length >= 3 && !/^\d+$/.test(word));
}

const capitals = (word: string) => word.replace(/[^A-Z]/g, "").length;

export interface SimilarNames {
  /** Stays the same while repositories come and go. */
  key: string;
  label: string;
  ids: string[];
}

/** Repositories that share a telling word in their names, the biggest group first. A guess to pick from, never applied by itself. */
export function similarNames(rows: readonly Pick<GitRepository, "id" | "name">[], organization: string): SimilarNames[] {
  const skip = new Set(wordsOf(organization).map((word) => word.toLowerCase()));
  const found = new Map<string, { label: string; ids: Set<string> }>();
  for (const row of rows) {
    for (const word of wordsOf(row.name)) {
      const lower = word.toLowerCase();
      const key = singular(lower);
      if (GENERIC.has(lower) || GENERIC.has(key) || skip.has(lower)) continue;
      const group = found.get(key) ?? { label: word, ids: new Set<string>() };
      // The spelling with the most capitals: "IELTS" rather than "ielts".
      if (capitals(word) > capitals(group.label)) group.label = word;
      group.ids.add(row.id);
      found.set(key, group);
    }
  }
  // Words that pick the same repositories are one group: "Exam" and "Prep" become "Exam Prep".
  const bySet = new Map<string, SimilarNames>();
  for (const [key, { label, ids }] of found) {
    if (ids.size < 2) continue;
    const members = [...ids];
    const nice = label.charAt(0).toUpperCase() + label.slice(1);
    const id = members.join(" ");
    const same = bySet.get(id);
    if (!same) bySet.set(id, { key, label: nice, ids: members });
    else if (same.label.split(" ").length < 3) same.label += ` ${nice}`;
  }
  return [...bySet.values()].sort((a, b) => b.ids.length - a.ids.length || a.label.localeCompare(b.label));
}

/** A name for a git project made from these: the word they all share, or the only one's own name. */
export function suggestName(rows: readonly Pick<GitRepository, "id" | "name">[], organization: string): string {
  if (rows.length === 1) return rows[0]!.name;
  return similarNames(rows, organization).find((g) => g.ids.length === rows.length)?.label ?? "";
}
