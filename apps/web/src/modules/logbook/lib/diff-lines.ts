/** One line of a difference between two versions of a log. */
export interface LineChange {
  kind: "same" | "added" | "removed";
  text: string;
}

/**
 * Line-by-line difference from `before` to `after` (longest common subsequence),
 * in reading order: removed lines sit just before the lines that replaced them.
 */
export function diffLines(before: readonly string[], after: readonly string[]): LineChange[] {
  const rows = before.length;
  const cols = after.length;
  // lcs[i][j]: length of the common subsequence of before[i..] and after[j..].
  const lcs: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      lcs[i]![j] = before[i] === after[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: LineChange[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (before[i] === after[j]) {
      out.push({ kind: "same", text: after[j]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: "removed", text: before[i]! });
      i++;
    } else {
      out.push({ kind: "added", text: after[j]! });
      j++;
    }
  }
  while (i < rows) out.push({ kind: "removed", text: before[i++]! });
  while (j < cols) out.push({ kind: "added", text: after[j++]! });
  return out;
}

/** "2 added, 1 removed", or "No changes". */
export function summariseChanges(changes: readonly LineChange[]): string {
  const added = changes.filter((c) => c.kind === "added").length;
  const removed = changes.filter((c) => c.kind === "removed").length;
  const parts = [added ? `${added} added` : "", removed ? `${removed} removed` : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : "No changes";
}
