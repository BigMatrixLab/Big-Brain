import { linesOutsideFences } from "./markdown-outline";

const TASK = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+)\[([ xX])\]((?:\s|$).*)$/;

/** 1-based source lines of every task item outside fenced code, in document order. */
export function taskLines(source: string): number[] {
  return linesOutsideFences(source)
    .filter(({ line }) => TASK.test(line))
    .map(({ index }) => index + 1);
}

/** Sets the Nth task item (0-based, document order) to checked or unchecked. Everything else is untouched. */
export function toggleTask(source: string, taskIndex: number, checked: boolean): string {
  const target = linesOutsideFences(source).filter(({ line }) => TASK.test(line))[taskIndex];
  if (!target) return source;
  const lines = source.split("\n");
  const raw = lines[target.index]!;
  const cr = raw.endsWith("\r") ? "\r" : "";
  const m = TASK.exec(cr ? raw.slice(0, -1) : raw);
  if (!m) return source;
  lines[target.index] = `${m[1]}[${checked ? "x" : " "}]${m[3]}${cr}`;
  return lines.join("\n");
}
