/** Lanes and labels for a new project's first board (the same as the api-client mock). */
export const NEW_PROJECT_LANES: { name: string; wipLimit?: number; done?: boolean }[] = [
  { name: "To do" },
  { name: "In progress", wipLimit: 4 },
  { name: "Review" },
  { name: "Done", done: true },
];

export const NEW_PROJECT_LABELS: { key: string; name: string; color: string }[] = [
  { key: "feature", name: "Feature", color: "#2563eb" },
  { key: "bug", name: "Bug", color: "#dc2626" },
  { key: "design", name: "Design", color: "#ea580c" },
  { key: "research", name: "Research", color: "#7c3aed" },
  { key: "docs", name: "Docs", color: "#16a34a" },
];
