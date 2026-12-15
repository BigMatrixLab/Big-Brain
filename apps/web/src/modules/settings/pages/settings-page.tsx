"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Bell, ChevronRight, Headphones, Monitor, PenLine, Shield, SunMoon, User, Video, type LucideIcon } from "lucide-react";
import { cx, useGlide } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { VoiceSettings } from "@/modules/voice/components/voice-settings";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { AppearanceSection } from "../components/appearance-section";
import { MessageBoxPanel } from "../components/message-box-panel";
import { NotificationsSection } from "../components/notifications-section";
import { ClipsSection } from "../components/clips-section";
import { ProfileSection } from "../components/profile-section";
import { SecuritySection } from "../components/security-section";
import { SessionsSection } from "../components/sessions-section";
import { SignatureSection } from "../components/signature-section";
import { DEFAULT_SECTION, SETTINGS_SECTIONS, SUPERADMIN_SECTIONS, parseSection, type SettingsSection } from "../lib/sections";

const ICONS: Record<SettingsSection, LucideIcon> = {
  profile: User,
  appearance: SunMoon,
  notifications: Bell,
  voice: Headphones,
  sessions: Monitor,
  security: Shield,
  clips: Video,
  signature: PenLine,
};

const CONTENT: Record<SettingsSection, () => ReactNode> = {
  profile: () => <ProfileSection />,
  appearance: () => (
    <div className="flex flex-col gap-5">
      <AppearanceSection />
      <MessageBoxPanel />
    </div>
  ),
  notifications: () => <NotificationsSection />,
  voice: () => <VoiceSettings />,
  sessions: () => <SessionsSection />,
  security: () => <SecuritySection />,
  clips: () => <ClipsSection />,
  signature: () => <SignatureSection />,
};

/**
 * Profile and settings. On wide screens: sections on the left, the chosen one
 * on the right. On phones: the list of sections first, then one section with
 * a way back. The section lives in `?tab=` so links and Back work.
 */
export default function SettingsPage() {
  const { can } = useViewer();
  const sections = SETTINGS_SECTIONS.filter((s) => can("superadmin") || !SUPERADMIN_SECTIONS.includes(s.id));
  const parsed = parseSection(useSearchParams().get("tab"));
  // A section the viewer may not see is treated like an unknown one.
  const chosen = parsed && sections.some((s) => s.id === parsed) ? parsed : null;
  const active = chosen ?? DEFAULT_SECTION;
  const sectionsRef = useRef<HTMLUListElement>(null);
  useGlide(sectionsRef, ".bb-nav");
  const meta = sections.find((s) => s.id === active) ?? SETTINGS_SECTIONS[0];

  return (
    <>
      <PageHeader title="Settings" description="Your profile, how Big-Matrix Ops looks, what reaches you, and how you sign in." />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[248px_minmax(0,1fr)] md:items-start">
        <nav aria-label="Settings sections" className={cx(chosen !== null && "max-md:hidden", "md:sticky md:top-0")}>
          {/* Each section as a tile: its number, icon, name and what is in it. */}
          <ul ref={sectionsRef} className="bb-settingsnav m-0 flex list-none flex-col gap-0.5 p-0 max-md:overflow-hidden max-md:rounded-card max-md:border max-md:border-separator max-md:bg-surface">
            {sections.map((section, index) => {
              const Icon = ICONS[section.id];
              const current = section.id === active;
              return (
                <li key={section.id} className="max-md:not-first:border-t max-md:border-separator">
                  <Link
                    href={routes.settings(section.id)}
                    aria-current={current ? "page" : undefined}
                    className={cx(
                      "bb-nav bb-settingsnav__item max-md:rounded-none",
                      current && "is-active",
                      // On phones the list is a menu of its own: nothing is "current" yet.
                      chosen === null && "max-md:[&.is-active]:bg-transparent max-md:[&.is-active]:font-normal max-md:[&.is-active_.bb-ico]:text-text-muted",
                    )}
                  >
                    <span className="bb-settingsnav__tile" aria-hidden>
                      <Icon className="bb-ico" aria-hidden />
                    </span>
                    <span className="bb-settingsnav__name min-w-0 flex-1 truncate">{section.label}</span>
                    <span className="bb-settingsnav__code max-md:hidden" aria-hidden>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <ChevronRight className="bb-ico md:hidden" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <section aria-labelledby="settings-section-title" className={cx("bb-fill-below-lg flex min-w-0 flex-col gap-4", chosen === null && "max-md:hidden")}>
          <Link href={routes.settings()} className="bb-link inline-flex items-center gap-1.5 self-start md:hidden">
            <ArrowLeft className="bb-ico" aria-hidden />
            All settings
          </Link>
          {/* The menu shows which section is open; the heading stays for screen readers. */}
          <h2 id="settings-section-title" className="bb-sr">
            {meta.label}
          </h2>
          {CONTENT[active]()}
        </section>
      </div>
    </>
  );
}
