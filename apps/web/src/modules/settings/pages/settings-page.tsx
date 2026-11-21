"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Bell, Calendar, ChevronRight, FileText, Headphones, Monitor, Shield, SunMoon, User, type LucideIcon } from "lucide-react";
import { cx } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { MyDocuments } from "@/modules/documents/components/my-documents";
import { VoiceSettings } from "@/modules/voice/components/voice-settings";
import { PageHeader } from "@/shell/page-header";
import { AppearanceSection } from "../components/appearance-section";
import { CalendarSection } from "../components/calendar-section";
import { NotificationsSection } from "../components/notifications-section";
import { ProfileSection } from "../components/profile-section";
import { SecuritySection } from "../components/security-section";
import { SessionsSection } from "../components/sessions-section";
import { DEFAULT_SECTION, SETTINGS_SECTIONS, parseSection, type SettingsSection } from "../lib/sections";

const ICONS: Record<SettingsSection, LucideIcon> = {
  profile: User,
  documents: FileText,
  appearance: SunMoon,
  notifications: Bell,
  calendar: Calendar,
  voice: Headphones,
  sessions: Monitor,
  security: Shield,
};

const CONTENT: Record<SettingsSection, () => ReactNode> = {
  profile: () => <ProfileSection />,
  documents: () => <MyDocuments />,
  appearance: () => <AppearanceSection />,
  notifications: () => <NotificationsSection />,
  calendar: () => <CalendarSection />,
  voice: () => <VoiceSettings />,
  sessions: () => <SessionsSection />,
  security: () => <SecuritySection />,
};

/**
 * Profile and settings. On wide screens: sections on the left, the chosen one
 * on the right. On phones: the list of sections first, then one section with
 * a way back. The section lives in `?tab=` so links and Back work.
 */
export default function SettingsPage() {
  const chosen = parseSection(useSearchParams().get("tab"));
  const active = chosen ?? DEFAULT_SECTION;
  const meta = SETTINGS_SECTIONS.find((s) => s.id === active) ?? SETTINGS_SECTIONS[0];

  return (
    <>
      <PageHeader title="Settings" description="Your profile and documents, how Big Brain looks, what reaches you, and how you sign in." />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[220px_minmax(0,1fr)] md:items-start">
        <nav aria-label="Settings sections" className={cx(chosen !== null && "max-md:hidden", "md:sticky md:top-20")}>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0 max-md:overflow-hidden max-md:rounded-card max-md:border max-md:border-separator max-md:bg-surface">
            {SETTINGS_SECTIONS.map((section) => {
              const Icon = ICONS[section.id];
              const current = section.id === active;
              return (
                <li key={section.id} className="max-md:not-first:border-t max-md:border-separator">
                  <Link
                    href={routes.settings(section.id)}
                    aria-current={current ? "page" : undefined}
                    className={cx(
                      "bb-nav max-md:h-auto max-md:min-h-14 max-md:rounded-none max-md:py-2.5",
                      current && "is-active",
                      // On phones the list is a menu of its own: nothing is "current" yet.
                      chosen === null && "max-md:[&.is-active]:bg-transparent max-md:[&.is-active]:font-normal max-md:[&.is-active_.bb-ico]:text-text-muted",
                    )}
                  >
                    <Icon className="bb-ico" aria-hidden />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>{section.label}</span>
                      <span className="type-meta text-text-muted md:hidden">{section.description}</span>
                    </span>
                    <ChevronRight className="bb-ico md:hidden" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <section aria-labelledby="settings-section-title" className={cx("flex min-w-0 flex-col gap-4", chosen === null && "max-md:hidden")}>
          <Link href={routes.settings()} className="bb-link inline-flex items-center gap-1.5 self-start md:hidden">
            <ArrowLeft className="bb-ico" aria-hidden />
            All settings
          </Link>
          <div className="flex flex-col gap-1">
            <h2 id="settings-section-title" className="type-section m-0 text-text">
              {meta.label}
            </h2>
            <p className="bb-muted m-0">{meta.description}</p>
          </div>
          {CONTENT[active]()}
        </section>
      </div>
    </>
  );
}
