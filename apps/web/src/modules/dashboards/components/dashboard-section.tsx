"use client";

import { type ReactNode } from "react";

export function Section({ id, title, actions, children }: { id: string; title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex min-w-0 scroll-mt-20 flex-col gap-3">
      {/* FUI: a section bar, the title on hatching, a rule, and the action as a chip. */}
      <div className="bb-sectionhead flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="bb-section m-0">
          {title}
        </h2>
        <span className="bb-sectionhead__rule" aria-hidden />
        {actions}
      </div>
      {children}
    </section>
  );
}
