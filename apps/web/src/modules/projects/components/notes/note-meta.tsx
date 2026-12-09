import { Lock, Users } from "lucide-react";
import { dhakaDayKey, formatShortDate, formatTime } from "@big-brain/shared";
import type { ProjectNoteSummary } from "@big-brain/types";

/** "Today 3:42 PM", "Yesterday 9:10 AM", else "20 Nov 3:42 PM". */
export function versionTime(iso: string, now: number = Date.now()): string {
  const day = dhakaDayKey(iso);
  if (day === dhakaDayKey(now)) return `Today ${formatTime(iso)}`;
  if (day === dhakaDayKey(now - 86_400_000)) return `Yesterday ${formatTime(iso)}`;
  return `${formatShortDate(iso)} ${formatTime(iso)}`;
}

export const SHARE_OPTIONS = [
  { value: "me", label: "Only me (view only for others)" },
  { value: "all", label: "Everyone in the project" },
];

/** Icon and a word, never colour alone. */
export function ShareBadge({ note }: { note: Pick<ProjectNoteSummary, "editableByOthers"> }) {
  const Icon = note.editableByOthers ? Users : Lock;
  return (
    <span className="type-meta inline-flex items-center gap-1 rounded-control border border-separator px-2 py-0.5 text-text-muted">
      <Icon className="bb-ico" aria-hidden />
      {note.editableByOthers ? "Others can edit" : "View only"}
    </span>
  );
}
