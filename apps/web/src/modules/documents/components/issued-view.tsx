"use client";

import type { ReactNode, RefObject } from "react";
import Link from "next/link";
import { Download, Plus, Stamp } from "lucide-react";
import type { DocumentRecord } from "@big-brain/types";
import type { DocumentRenderData } from "@big-brain/document-templates";
import { Button } from "@big-brain/ui";
import { openPrintView, verifyUrl } from "../lib/documents";
import { ScaledDocument } from "./scaled-document";

export interface IssuedViewProps {
  record: DocumentRecord;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onIssueAnother: () => void;
  /** Where the person's documents are listed: their Documents tab. */
  backHref: string;
  backLabel: string;
  /** Says what happens next for the person, such as the invite email. */
  next: ReactNode;
}

/** After issuing: the reference, Download PDF and the letterhead as issued. */
export function IssuedView({ record, headingRef, onIssueAnother, backHref, backLabel, next }: IssuedViewProps) {
  const data: DocumentRenderData | null = record.entityId
    ? {
        typeId: record.typeId,
        typeName: record.typeName,
        entityId: record.entityId,
        personName: record.person?.name ?? "",
        fields: record.fields,
        referenceNumber: record.referenceNumber,
        issuedAt: record.issuedAt,
        signatory: record.signatory,
        status: "issued",
        verifyUrl: verifyUrl(record.referenceNumber),
      }
    : null;
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <section className="bb-panel bb-cut bb-empty" aria-labelledby="issued-title" role="status">
        <span className="bb-empty__icon bg-success-soft text-success" aria-hidden>
          <Stamp className="bb-ico" aria-hidden />
        </span>
        <h2 id="issued-title" ref={headingRef} tabIndex={-1} className="bb-empty__title bb-section m-0 outline-none focus-visible:shadow-none">
          {record.typeName} issued
        </h2>
        <p className="bb-empty__text bb-muted m-0">
          Reference <span className="bb-mono text-text">{record.referenceNumber}</span>. {next}
        </p>
        <div className="bb-empty__actions flex-wrap">
          <Button variant="solid" icon={Download} onClick={() => openPrintView(record.id)}>
            Download PDF
          </Button>
          <Button variant="secondary" icon={Plus} onClick={onIssueAnother}>
            Issue another
          </Button>
        </div>
        <p className="bb-muted m-0 type-meta">
          Download PDF opens a print-ready page. In the print dialog, choose Save as PDF.{" "}
          <Link href={backHref} className="bb-link">
            {backLabel}
          </Link>
        </p>
      </section>
      {data ? <ScaledDocument data={data} headingLevel={3} /> : null}
    </div>
  );
}
