"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Info, Printer, ShieldCheck } from "lucide-react";
import { Alert, Button, LoadingRegion, Skeleton } from "@big-brain/ui";
import { ApiError } from "@big-brain/api-client";
import { MockPanel } from "@/dev/mock-panel";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageError } from "@/shell/states";
import { ScaledDocument } from "../components/scaled-document";
import { renderDataFor } from "../lib/documents";

/**
 * The print view: one A4 page and nothing else, outside the app shell.
 * "Download PDF" opens it with `print=1`, which opens the browser's print
 * dialog once the page and its fonts are ready (decision 0005).
 */
export default function PrintPage() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const autoPrint = params.get("print") === "1";
  const doc = useResource(
    () => (id ? api.documents.get(id) : Promise.reject(new ApiError("not_found", "No document was chosen. Open one from My documents.", 404))),
    [id],
  );
  const printed = useRef(false);

  useEffect(() => {
    if (doc.status === "ready") document.title = `${doc.data.title}${doc.data.referenceNumber ? ` ${doc.data.referenceNumber}` : ""} · Big-Matrix Ops`;
  }, [doc.status, doc.data]);

  useEffect(() => {
    if (!autoPrint || doc.status !== "ready" || printed.current) return;
    printed.current = true;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) window.setTimeout(() => window.print(), 150);
    });
    return () => {
      cancelled = true;
    };
  }, [autoPrint, doc.status]);

  const data = doc.status === "ready" ? renderDataFor(doc.data) : null;

  return (
    <div className="min-h-dvh bg-bg text-text print:min-h-0 print:bg-transparent">
      <div className="sticky top-0 z-10 border-b border-separator bg-surface print:hidden">
        <div className="mx-auto flex max-w-[860px] flex-wrap items-center gap-3 px-4 py-3">
          <Link href={routes.documents} className="bb-btn bb-btn--ghost bb-btn--sm">
            <ArrowLeft className="bb-ico" aria-hidden />
            My documents
          </Link>
          <h1 className="bb-section m-0 min-w-0 flex-1 truncate">{doc.status === "ready" ? doc.data.title : "Document"}</h1>
          {data ? (
            <Button variant="solid" icon={Printer} onClick={() => window.print()}>
              Print or save as PDF
            </Button>
          ) : null}
        </div>
        {data ? (
          <div className="mx-auto max-w-[860px] px-4 pb-3">
            <p className="bb-notice bb-muted m-0 flex items-start gap-1.5 standard:type-meta">
              <Info className="bb-ico mt-0.5 flex-none" aria-hidden />
              <span>To save a PDF, choose Save as PDF as the destination in the print dialog. Set margins to Default and turn headers and footers off.</span>
            </p>
          </div>
        ) : null}
      </div>

      <main className="mx-auto flex max-w-[860px] flex-col gap-4 px-4 py-6 print:m-0 print:block print:max-w-none print:p-0">
        {doc.status === "loading" && (
          <LoadingRegion label="Loading the document" className="mx-auto w-full max-w-[794px]">
            <Skeleton shape="block" height={600} />
          </LoadingRegion>
        )}
        {doc.status === "error" && <PageError error={doc.error} onRetry={doc.reload} title="Could not open this document" />}
        {doc.status === "ready" && doc.data.viewAudited && (
          <Alert tone="info" icon={ShieldCheck} title="This view is recorded" className="print:hidden">
            Opening someone else&apos;s document is written to the audit log.
          </Alert>
        )}
        {data && <ScaledDocument data={data} headingLevel={2} />}
        {doc.status === "ready" && !data && (
          <Alert tone="info" title="This draft has no entity yet" className="print:hidden">
            Choose Company or Lab in the issue flow to see it on a letterhead.
          </Alert>
        )}
      </main>
      <div className="print:hidden">
        <MockPanel />
      </div>
    </div>
  );
}
