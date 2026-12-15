import type { CardPriority } from "@big-brain/types";

const TONE: Record<CardPriority, string> = { low: "var(--success)", medium: "var(--warning)", high: "var(--danger)" };

/** The level's colour as a dot. Always shown next to the word, never alone. */
export function PriorityDot({ priority }: { priority: CardPriority }) {
  return <span aria-hidden className="inline-block size-2 shrink-0 rounded-full" style={{ background: TONE[priority] }} />;
}
