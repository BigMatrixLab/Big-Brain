"use client";

import Link from "next/link";
import { formatDate, greeting } from "@big-brain/shared";
import { navFor } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { firstName } from "@/shared/utils/names";
import { PageHeader } from "@/shell/page-header";

/**
 * Placeholder Home (HANDOFF.md page 6). The real page, with my cards, this
 * week's log, meetings and notifications, replaces the shortcuts below.
 */
export default function HomePage() {
  const { viewer } = useViewer();
  const now = new Date();
  const shortcuts = navFor(viewer).filter((item) => item.label !== "Home");

  return (
    <>
      <PageHeader title={`${greeting(now)}, ${firstName(viewer.name)}`} navTitle="Home" description={formatDate(now)} />
      <section aria-labelledby="home-shortcuts" className="flex flex-col gap-3">
        <h2 id="home-shortcuts" className="bb-label m-0">
          Go to
        </h2>
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4">
          {shortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className="bb-panel bb-cut flex min-h-16 items-center gap-3 p-4 text-text no-underline hover:bg-surface-raised focus-visible:shadow-focus"
                >
                  <span className="bb-icon-tile" aria-hidden>
                    <Icon className="bb-ico" aria-hidden />
                  </span>
                  <span className="type-ui font-semibold">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
