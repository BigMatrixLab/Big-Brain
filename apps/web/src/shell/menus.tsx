"use client";

import { useRouter } from "next/navigation";
import { Bell, ChevronUp, CircleHelp, Command, FlaskConical, KeyRound, LogOut, Mail, ShieldCheck, Smartphone, SunMoon, User } from "lucide-react";
import { openMockPanel } from "@/dev/mock-panel";
import { Avatar, IconButton, Menu, RoleBadge, cx, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { useShell } from "./shell-context";
import { SHELL_KEYS } from "./storage";
import { useInstallApp } from "@/shared/pwa/use-install-app";

/** Placeholder until the feedback address is decided (HANDOFF.md, Still open). */
export const FEEDBACK_MAILTO = "mailto:feedback@big-matrix.com?subject=Big-Matrix%20Ops%20feedback";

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

const LEVEL_WORD = { member: "Member", admin: "Admin", superadmin: "Superadmin" } as const;
const ENTITY_WORD = { solutions: "Company", lab: "Lab" } as const;

/** Your settings by section, then Sign out on its own. */
function useProfileItems(): MenuEntry[] {
  const router = useRouter();
  const signOut = useSignOut();
  return [
    { id: "profile", label: "Profile", description: "Photo, name, phone and title", icon: User, onSelect: () => router.push(routes.settings()) },
    { id: "appearance", label: "Appearance", description: "Theme, light or dark, and sounds", icon: SunMoon, onSelect: () => router.push(routes.settings("appearance")) },
    { id: "notifications", label: "Notifications", description: "What reaches you, and where", icon: Bell, onSelect: () => router.push(routes.settings("notifications")) },
    { id: "security", label: "Security", description: "Password, 2FA and recovery codes", icon: ShieldCheck, onSelect: () => router.push(routes.settings("security")) },
    { kind: "separator", id: "sep" },
    { id: "sign-out", label: "Sign out", icon: LogOut, danger: true, onSelect: signOut },
  ];
}

/** The card at the top of the open menu: who is signed in, their access and 2FA. */
function AccountCard() {
  const { viewer } = useViewer();
  const entities = viewer.entityIds.map((id) => ENTITY_WORD[id]).join(" and ");
  return (
    <div className="bb-acct">
      <div className="bb-acct__who">
        <Avatar name={viewer.name} color={viewer.role.color} src={viewer.avatarUrl} size="md" />
        <span className="flex min-w-0 flex-col">
          <span className="bb-acct__name truncate">{viewer.name}</span>
          <span className="bb-acct__title truncate">{viewer.title ?? viewer.role.name}</span>
          <span className="bb-acct__email truncate">{viewer.email}</span>
        </span>
      </div>
      <div className="bb-acct__chips">
        <span className="bb-acct__chip is-lit">
          {viewer.level !== "member" ? <ShieldCheck className="bb-ico" aria-hidden /> : null}
          {LEVEL_WORD[viewer.level]}
        </span>
        {entities ? <span className="bb-acct__chip">{entities}</span> : null}
        <span className={cx("bb-acct__chip", viewer.twoFactorEnabled ? "is-ok" : "is-warn")}>
          <KeyRound className="bb-ico" aria-hidden />
          {viewer.twoFactorEnabled ? "2FA on" : "2FA off"}
        </span>
      </div>
    </div>
  );
}

export interface ProfileMenuProps {
  /** full: avatar, name and role badge (sidebar). compact: the avatar alone (rail, phone toolbar). */
  variant?: "full" | "compact";
  className?: string;
}

/** The signed-in person's menu: an account card, settings by section, Sign out. */
export function ProfileMenu({ variant = "full", className }: ProfileMenuProps) {
  const { viewer } = useViewer();
  const items = useProfileItems();
  const label = `Account menu for ${viewer.name}`;

  const trigger =
    variant === "full" ? (
      <button
        type="button"
        className={cx("bb-sidebar__foot bb-usercard w-full cursor-pointer border-0 bg-transparent text-left text-text focus-visible:shadow-focus", className)}
        aria-label={label}
      >
        <Avatar name={viewer.name} color={viewer.role.color} src={viewer.avatarUrl} size="sm" />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="bb-usercard__name w-full truncate text-[13px] font-semibold">{viewer.name}</span>
          <RoleBadge role={viewer.role} level={viewer.level} />
        </span>
        <span className="bb-usercard__chev" aria-hidden>
          <ChevronUp className="bb-ico" aria-hidden />
        </span>
      </button>
    ) : (
      <button
        type="button"
        className={cx("bb-btn bb-btn--icon bb-btn--ghost bb-usercard--compact rounded-pill p-0", className)}
        aria-label={label}
        title={viewer.name}
      >
        <Avatar name={viewer.name} color={viewer.role.color} src={viewer.avatarUrl} size="sm" />
      </button>
    );

  return <Menu label={label} items={items} trigger={trigger} header={<AccountCard />} className="bb-menu--account" align={variant === "full" ? "start" : "end"} />;
}

/** Keyboard shortcuts, Install app, Send feedback. */
export function HelpMenu() {
  const router = useRouter();
  const { open } = useShell();
  const { installed, install } = useInstallApp();
  return (
    <Menu
      label="Help"
      align="end"
      items={[
        { id: "shortcuts", label: "Keyboard shortcuts", icon: Command, shortcut: "?", onSelect: () => open("shortcuts") },
        ...(installed ? [] : [{ id: "install", label: "Install app", icon: Smartphone, description: "Add it to your home screen. Needed for notifications on iPhone", onSelect: () => void install().then((done) => (done ? undefined : router.push(routes.installGuide))) }]),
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
