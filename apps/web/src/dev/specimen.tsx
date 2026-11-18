import type { ReactNode } from "react";

/** One component on /dev/components: name, the README it follows, and its states. */
export function Specimen({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <section id={name.toLowerCase().replace(/\s+/g, "-")} className="flex scroll-mt-6 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="bb-section">{name}</h3>
        {note && <span className="bb-muted text-[13px]">{note}</span>}
      </div>
      <div className="bb-panel">
        <div className="bb-panel__body flex flex-col gap-4 pt-4">{children}</div>
      </div>
    </section>
  );
}

/** A labelled row of states inside a specimen. */
export function States({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="bb-label">{label}</span>
      <div className="bb-row">{children}</div>
    </div>
  );
}
