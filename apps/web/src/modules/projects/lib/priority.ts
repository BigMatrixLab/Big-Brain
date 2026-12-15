import type { CardPriority } from "@big-brain/types";

/** The three levels, lowest first. The word is always shown with the colour. */
export const PRIORITIES: { value: CardPriority; label: string; hint: string }[] = [
  { value: "low", label: "Low", hint: "Can wait" },
  { value: "medium", label: "Medium", hint: "The usual" },
  { value: "high", label: "High", hint: "Do this first" },
];

export const priorityLabel = (p: CardPriority): string => PRIORITIES.find((x) => x.value === p)?.label ?? "Medium";
