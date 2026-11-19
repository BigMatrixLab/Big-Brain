"use client";

import ActionsSection from "@/dev/sections/actions";
import ChartsSection from "@/dev/sections/charts";
import ControlsSection from "@/dev/sections/controls";
import DataSection from "@/dev/sections/data";
import DisplaySection from "@/dev/sections/display";
import FormsSection from "@/dev/sections/forms";
import ModulesRecordsSection from "@/dev/sections/modules-records";
import ModulesWorkSection from "@/dev/sections/modules-work";
import OverlaysSection from "@/dev/sections/overlays";
import { MockPanel } from "@/dev/mock-panel";
import { useSyncExternalStore } from "react";
import { useAppearance } from "@/shared/theme/theme-provider";

const noop = () => () => {};

const GROUPS = [
  { id: "actions", title: "Actions", Section: ActionsSection },
  { id: "forms", title: "Text fields", Section: FormsSection },
  { id: "controls", title: "Choices and inputs", Section: ControlsSection },
  { id: "overlays", title: "Overlays and navigation", Section: OverlaysSection },
  { id: "display", title: "Display", Section: DisplaySection },
  { id: "data", title: "Tables and stats", Section: DataSection },
  { id: "charts", title: "Charts", Section: ChartsSection },
  { id: "modules-work", title: "Projects, chat and notifications", Section: ModulesWorkSection },
  { id: "modules-records", title: "Log Book, finance and documents", Section: ModulesRecordsSection },
];

/** Every packages/ui component in every state. Check it against design/components/index.html. */
export default function ComponentsPage() {
  const { theme, mode } = useAppearance();
  // Specimens print fixed dates and times in the viewer's time zone, which the static HTML cannot know.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <span className="bb-label">Developer</span>
        <h1 className="bb-title">Components</h1>
        <p className="bb-muted">
          Showing {theme === "fui" ? "FUI" : `Standard, ${mode} mode`}. Switch theme and mode from the Mock panel.
        </p>
        <nav aria-label="Component groups" className="bb-row">
          {GROUPS.map((g) => (
            <a key={g.id} className="bb-link" href={`#group-${g.id}`}>
              {g.title}
            </a>
          ))}
        </nav>
      </header>
      {GROUPS.map(({ id, title, Section }) => (
        <section key={id} id={`group-${id}`} className="flex scroll-mt-6 flex-col gap-6">
          <h2 className="bb-title">{title}</h2>
          {mounted ? <Section /> : null}
        </section>
      ))}
      <MockPanel />
    </main>
  );
}
