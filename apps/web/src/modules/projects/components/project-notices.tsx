"use client";

import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { formatRelative } from "@big-brain/shared";
import type { Project, ProjectNotice } from "@big-brain/types";
import { cx, Menu, RollingNumber } from "@big-brain/ui";
import { NOTIFICATION_KINDS } from "@/shell/notification-kinds";
import { plural } from "../lib/project";

const SHOWN = 8;

/** The number on a project: what waits for the viewer there. Pressing it lists them; opening one marks it read. */
export function ProjectNotices({ project, notices, onSeen, className }: { project: Project; notices: ProjectNotice[]; onSeen: (ids: string[]) => void; className?: string }) {
  const router = useRouter();
  if (notices.length === 0) return null;
  const words = `${plural(notices.length, "unread notification")} in ${project.name}`;
  const more = notices.length - SHOWN;
  return (
    // A press here must not open the project (the row or card does that).
    <span className={cx("relative inline-flex shrink-0", className)} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Menu
        label={words}
        trigger={
          <button type="button" aria-label={words} title={words} className="bb-projcount">
            <RollingNumber value={notices.length > 99 ? "99+" : notices.length} />
          </button>
        }
        items={[
          ...(more > 0 ? [{ kind: "group" as const, id: "newest", label: `Newest ${SHOWN} of ${notices.length}` }] : []),
          ...notices.slice(0, SHOWN).map((n) => ({
            id: n.id,
            label: n.title,
            description: formatRelative(n.createdAt),
            icon: NOTIFICATION_KINDS[n.kind].icon,
            onSelect: () => {
              onSeen([n.id]);
              router.push(n.link);
            },
          })),
          { kind: "separator", id: "sep" },
          { id: "all", label: "Mark all read", icon: CheckCheck, onSelect: () => onSeen(notices.map((n) => n.id)) },
        ]}
      />
    </span>
  );
}
