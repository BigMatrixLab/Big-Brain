"use client";

import { useRouter } from "next/navigation";
import { ChevronUp, CircleHelp, Command, FlaskConical, LogOut, Mail, Smartphone, SunMoon, User } from "lucide-react";
import { openMockPanel } from "@/dev/mock-panel";
import { Avatar, IconButton, Menu, RoleBadge, cx, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { useShell } from "./shell-context";
import { SHELL_KEYS } from "./storage";

/** Placeholder until the feedback address is decided (HANDOFF.md, Still open). */
export const FEEDBACK_MAILTO = "mailto:feedback@big-matrix.com?subject=Big%20Brain%20feedback";

function useSignOut(): () => void {
  const router = useRouter();
  return () => {
    try {
      window.sessionStorage.removeItem(SHELL_KEYS.freshSignIn);
    } catch {
      // Nothing to clear.
    }
    api.auth
      .signOut()
      .catch(() => undefined)
      .finally(() => router.push(routes.signIn));
  };
}

/** Profile and settings, Appearance, Sign out. */
function useProfileItems(): MenuEntry[] {
  const router = useRouter();
  const signOut = useSignOut();
  return [
    { id: "profile", label: "Profile and settings", icon: User, onSelect: () => router.push(routes.settings()) },
    { id: "appearance", label: "Appearance", icon: SunMoon, onSelect: () => router.push(routes.settings("appearance")) },
    { kind: "separator", id: "sep" },
    { id: "sign-out", label: "Sign out", icon: LogOut, onSelect: signOut },
  ];
}

export interface ProfileMenuProps {
  /** full: avatar, name and role badge (sidebar). compact: the avatar alone (rail, phone toolbar). */
  variant?: "full" | "compact";
  className?: string;
}

/** The signed-in person's menu. */
export function ProfileMenu({ variant = "full", className }: ProfileMenuProps) {
  const { viewer } = useViewer();
  const items = useProfileItems();
  const label = `Account menu for ${viewer.name}`;

  const trigger =
    variant === "full" ? (
      <button
        type="button"
        className={cx("bb-sidebar__foot w-full cursor-pointer border-0 bg-transparent text-left text-text focus-visible:shadow-focus", className)}
        aria-label={label}
      >
        <Avatar name={viewer.name} color={viewer.role.color} src={viewer.avatarUrl} size="sm" />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="w-full truncate text-[13px] font-semibold">{viewer.name}</span>
          <RoleBadge role={viewer.role} level={viewer.level} />
        </span>
        <ChevronUp className="bb-ico text-text-muted" aria-hidden />
      </button>
    ) : (
      <button
        type="button"
        className={cx("bb-btn bb-btn--icon bb-btn--ghost rounded-pill p-0", className)}
        aria-label={label}
        title={viewer.name}
      >
        <Avatar name={viewer.name} color={viewer.role.color} src={viewer.avatarUrl} size="sm" />
      </button>
    );

  return <Menu label={label} items={items} trigger={trigger} align={variant === "full" ? "start" : "end"} />;
}

/** Keyboard shortcuts, Install on iPhone, Send feedback. */
export function HelpMenu() {
  const router = useRouter();
  const { open } = useShell();
  return (
    <Menu
      label="Help"
      align="end"
      items={[
        { id: "shortcuts", label: "Keyboard shortcuts", icon: Command, shortcut: "?", onSelect: () => open("shortcuts") },
        { id: "install", label: "Install on iPhone", icon: Smartphone, description: "Needed for notifications on iPhone", onSelect: () => router.push(routes.installGuide) },
        { id: "feedback", label: "Send feedback", icon: Mail, onSelect: () => window.location.assign(FEEDBACK_MAILTO) },
        ...(api.mode === "mock"
          ? [
              { kind: "separator" as const, id: "sep-mock" },
              { id: "mock", label: "Mock data panel", icon: FlaskConical, description: "Theme, data scenario, signed in as", onSelect: openMockPanel },
            ]
          : []),
      ]}
      trigger={<IconButton label="Help" icon={CircleHelp} />}
    />
  );
}
