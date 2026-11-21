import type { ReactNode } from "react";
import type { EntityId } from "@big-brain/types";
import { labLetterhead } from "./lab/letterhead";
import type { Letterhead } from "./letterhead-types";
import { REPORT_CSS, reportPageRule } from "./report-styles";
import { solutionsLetterhead } from "./solutions/letterhead";

/** The header for a report that covers both entities: no single letterhead applies. */
export const NEUTRAL_LETTERHEAD: Omit<Letterhead, "entityId"> = {
  legalName: "Big-Matrix",
  shortName: "Big-Matrix",
  monogram: "BM",
  markStyle: "outline",
  tagline: "Big-Matrix Solutions and Big-Matrix R&D Lab",
  addressLines: ["Dhaka, Bangladesh"],
  contactLine: "",
  placeholder: true,
};

/** The entity's letterhead, or the neutral header when `entityId` is null. */
export function reportLetterhead(entityId: EntityId | null): Omit<Letterhead, "entityId"> {
  if (entityId === "lab") return labLetterhead;
  if (entityId === "solutions") return solutionsLetterhead;
  return NEUTRAL_LETTERHEAD;
}

export interface ReportPageProps {
  /** Letterhead entity; null for the neutral header. */
  entityId: EntityId | null;
  title: string;
  /** Lines under the title: export date, filters. */
  meta: string[];
  orientation?: "portrait" | "landscape";
  /** Level of the title. 1 on the print view. */
  headingLevel?: 1 | 2;
  children: ReactNode;
}

/**
 * A report on letterhead (fund sheet, finance overview) that flows over as many A4 pages as it
 * needs. Rendered in the browser and saved as PDF from the print dialog (decision 0005).
 */
export function ReportPage({ entityId, title, meta, orientation = "portrait", headingLevel = 1, children }: ReportPageProps) {
  const Title = `h${headingLevel}` as const;
  const letterhead = reportLetterhead(entityId);
  return (
    <article className={`bbrep${orientation === "landscape" ? " bbrep--landscape" : ""}`} aria-label={title}>
      <style href="bb-report-templates" precedence="default">
        {REPORT_CSS}
      </style>
      <style href={`bb-report-page-${orientation}`} precedence="default">
        {reportPageRule(orientation)}
      </style>
      <header className="bbrep-head">
        <div className="bbrep-brand">
          <span className={`bbrep-mark bbrep-mark--${letterhead.markStyle}`} aria-hidden>
            {letterhead.monogram}
          </span>
          <div>
            <p className="bbrep-name">{letterhead.legalName}</p>
            <p className="bbrep-tagline">{letterhead.tagline}</p>
          </div>
        </div>
        <div className="bbrep-contact">
          {letterhead.addressLines.map((line) => (
            <div key={line}>{line}</div>
          ))}
          {letterhead.contactLine ? <div>{letterhead.contactLine}</div> : null}
        </div>
      </header>
      <Title className="bbrep-title">{title}</Title>
      {meta.map((line) => (
        <p key={line} className="bbrep-meta">
          {line}
        </p>
      ))}
      {children}
      <footer className="bbrep-foot">
        {letterhead.legalName} · {letterhead.addressLines.join(", ")} · Exported from Big Brain. Only approved expenses count as spent.
      </footer>
    </article>
  );
}
