import { ChevronDown, Lock, Users } from "lucide-react";
import { dhakaDayKey, formatShortDate, formatTime } from "@big-brain/shared";
import type { ProjectNoteSummary } from "@big-brain/types";
import { cx, Menu } from "@big-brain/ui";

/** "Today 3:42 PM", "Yesterday 9:10 AM", else "20 Nov 3:42 PM". */
export function versionTime(iso: string, now: number = Date.now()): string {
  const day = dhakaDayKey(iso);
  if (day === dhakaDayKey(now)) return `Today ${formatTime(iso)}`;
  if (day === dhakaDayKey(now - 86_400_000)) return `Yesterday ${formatTime(iso)}`;
  return `${formatShortDate(iso)} ${formatTime(iso)}`;
}

const CHIP =
  "type-meta inline-flex min-h-6 items-center gap-1.5 rounded-full border border-separator bg-surface-raised px-2.5 py-0.5 text-text-muted";

/** Icon and a word, never colour alone. */
export function ShareBadge({ note }: { note: Pick<ProjectNoteSummary, "editableByOthers"> }) {
  const Icon = note.editableByOthers ? Users : Lock;
  return (
    <span className={CHIP}>
      <Icon className="bb-ico" aria-hidden />
      {note.editableByOthers ? "Others can edit" : "View only"}
    </span>
  );
}

/** The owner's control: the badge itself opens a two-choice menu, so no form field is needed beside the title. */
export function ShareMenu({ editableByOthers, onChange }: { editableByOthers: boolean; onChange: (others: boolean) => void }) {
  const Icon = editableByOthers ? Users : Lock;
  return (
    <Menu
      label="Who can edit"
      align="start"
      trigger={
        <button type="button" className={cx(CHIP, "cursor-pointer hover:bg-hover hover:text-text pointer-coarse:min-h-11")}>
          <Icon className="bb-ico" aria-hidden />
          <span className="sr-only">Who can edit: </span>
          {editableByOthers ? "Others can edit" : "View only"}
          <ChevronDown className="bb-ico" aria-hidden />
        </button>
      }
      items={[
        { id: "me", kind: "radio", checked: !editableByOthers, label: "Only me", description: "Everyone else can read it", icon: Lock, onSelect: () => onChange(false) },
        { id: "all", kind: "radio", checked: editableByOthers, label: "Everyone in the project", description: "Members can edit the text", icon: Users, onSelect: () => onChange(true) },
      ]}
    />
  );
}
